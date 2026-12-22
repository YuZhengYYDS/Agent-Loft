"""Pixel grid canvas and compact indexed-palette JSON serializer.

Used by authoring scripts in config/scripts/pixel-art/ to generate
reproducible, human-readable JSON sprite packs and Pillow preview PNGs.
"""

from __future__ import annotations

from typing import Iterable
from PIL import Image

LEGEND_CHARS = (
    "abcdefghijklmnopqrstuvwxyz"
    "ABCDEFGHIJKLMNOPQRSTUVWXYZ"
    "0123456789"
    "!#$%&*+-/:;<=>?@^_~"
)


def hex_to_rgba(hex_color: str) -> tuple[int, int, int, int]:
    if not hex_color:
        return (0, 0, 0, 0)
    h = hex_color.lstrip("#")
    if len(h) == 6:
        return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), 255)
    if len(h) == 8:
        return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), int(h[6:8], 16))
    raise ValueError(f"Unsupported color: {hex_color}")


class PixelCanvas:
    """2D art-pixel grid storing semantic or palette token strings."""

    def __init__(self, width: int, height: int) -> None:
        self.w = width
        self.h = height
        self.grid: list[list[str]] = [["." for _ in range(width)] for _ in range(height)]

    def clone(self) -> "PixelCanvas":
        copy = PixelCanvas(self.w, self.h)
        copy.grid = [row[:] for row in self.grid]
        return copy

    def in_bounds(self, x: int, y: int) -> bool:
        return 0 <= x < self.w and 0 <= y < self.h

    def get(self, x: int, y: int) -> str:
        return self.grid[y][x] if self.in_bounds(x, y) else "."

    def px(self, x: int, y: int, token: str) -> None:
        if self.in_bounds(x, y):
            self.grid[y][x] = token

    def hline(self, x0: int, x1: int, y: int, token: str) -> None:
        if x1 < x0:
            x0, x1 = x1, x0
        for x in range(x0, x1 + 1):
            self.px(x, y, token)

    def vline(self, x: int, y0: int, y1: int, token: str) -> None:
        if y1 < y0:
            y0, y1 = y1, y0
        for y in range(y0, y1 + 1):
            self.px(x, y, token)

    def rect(self, x: int, y: int, w: int, h: int, token: str) -> None:
        for yy in range(y, y + h):
            for xx in range(x, x + w):
                self.px(xx, yy, token)

    def box(self, x: int, y: int, w: int, h: int, border: str, fill: str | None = None) -> None:
        if fill is not None and w > 2 and h > 2:
            self.rect(x + 1, y + 1, w - 2, h - 2, fill)
        self.hline(x, x + w - 1, y, border)
        self.hline(x, x + w - 1, y + h - 1, border)
        self.vline(x, y, y + h - 1, border)
        self.vline(x + w - 1, y, y + h - 1, border)

    def rounded_rect(
        self, x: int, y: int, w: int, h: int, fill: str, border: str | None = None
    ) -> None:
        for yy in range(y, y + h):
            for xx in range(x, x + w):
                is_corner = (xx in (x, x + w - 1)) and (yy in (y, y + h - 1))
                if is_corner:
                    continue
                is_edge = (
                    xx == x
                    or xx == x + w - 1
                    or yy == y
                    or yy == y + h - 1
                    or (xx in (x + 1, x + w - 2) and yy in (y + 1, y + h - 2))
                )
                if border is not None and is_edge:
                    self.px(xx, yy, border)
                else:
                    self.px(xx, yy, fill)

    def ellipse(self, cx: float, cy: float, rx: float, ry: float, token: str) -> None:
        x0 = int(cx - rx - 1)
        x1 = int(cx + rx + 1)
        y0 = int(cy - ry - 1)
        y1 = int(cy + ry + 1)
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1):
                dx = (x + 0.5 - cx) / rx
                dy = (y + 0.5 - cy) / ry
                if dx * dx + dy * dy <= 1.0:
                    self.px(x, y, token)

    def line(self, x0: int, y0: int, x1: int, y1: int, token: str) -> None:
        dx = abs(x1 - x0)
        dy = -abs(y1 - y0)
        sx = 1 if x0 < x1 else -1
        sy = 1 if y0 < y1 else -1
        err = dx + dy
        x, y = x0, y0
        while True:
            self.px(x, y, token)
            if x == x1 and y == y1:
                break
            e2 = 2 * err
            if e2 >= dy:
                err += dy
                x += sx
            if e2 <= dx:
                err += dx
                y += sy

    def stamp_ascii(
        self, x0: int, y0: int, rows: Iterable[str], char_map: dict[str, str]
    ) -> None:
        for dy, row in enumerate(rows):
            for dx, ch in enumerate(row):
                if ch == " " or ch == ".":
                    continue
                tok = char_map.get(ch)
                if tok:
                    self.px(x0 + dx, y0 + dy, tok)

    def blit(self, other: "PixelCanvas", x0: int = 0, y0: int = 0) -> None:
        for y in range(other.h):
            for x in range(other.w):
                tok = other.grid[y][x]
                if tok != ".":
                    self.px(x0 + x, y0 + y, tok)

    def auto_outline(self, outline_token: str = "O", ignore: set[str] | None = None) -> None:
        """Add 4-connected outline around non-transparent pixels."""
        skip = ignore or set()
        to_mark: list[tuple[int, int]] = []
        for y in range(self.h):
            for x in range(self.w):
                if self.grid[y][x] != ".":
                    continue
                for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
                    nt = self.get(nx, ny)
                    if nt != "." and nt != outline_token and nt not in skip:
                        to_mark.append((x, y))
                        break
        for x, y in to_mark:
            self.grid[y][x] = outline_token

    def mirror_x(self) -> "PixelCanvas":
        out = PixelCanvas(self.w, self.h)
        for y in range(self.h):
            out.grid[y] = list(reversed(self.grid[y]))
        return out

    def encode(self) -> dict[str, object]:
        """Serialize to compact { w, h, legend, rows } JSON dict."""
        tokens: list[str] = []
        seen: set[str] = {"."}
        for row in self.grid:
            for tok in row:
                if tok not in seen:
                    seen.add(tok)
                    tokens.append(tok)
        if len(tokens) > len(LEGEND_CHARS):
            raise ValueError(f"Sprite uses {len(tokens)} tokens (max {len(LEGEND_CHARS)})")
        tok_to_ch = {".": "."}
        legend: dict[str, str] = {}
        for idx, tok in enumerate(tokens):
            ch = LEGEND_CHARS[idx]
            tok_to_ch[tok] = ch
            legend[ch] = tok
        rows = ["".join(tok_to_ch[tok] for tok in row) for row in self.grid]
        return {"w": self.w, "h": self.h, "legend": legend, "rows": rows}

    def to_image(
        self, palette: dict[str, str], slot_map: dict[str, str] | None = None
    ) -> Image.Image:
        img = Image.new("RGBA", (self.w, self.h), (0, 0, 0, 0))
        px_data = img.load()
        assert px_data is not None
        for y in range(self.h):
            for x in range(self.w):
                tok = self.grid[y][x]
                if tok == ".":
                    continue
                resolved = slot_map.get(tok, tok) if slot_map else tok
                color = palette.get(resolved, resolved if resolved.startswith("#") else "")
                if color:
                    px_data[x, y] = hex_to_rgba(color)
        return img
