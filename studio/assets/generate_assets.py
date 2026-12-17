#!/usr/bin/env python3
"""Reproducible generator for Agent Loft — Logo Option A (Loft A-Frame) assets.

Generates every icon, logo, preview, and macOS menu-bar tray asset needed by
Patch 30 (30-brand-ui) in exact upstream filenames, dimensions, color modes,
and alpha conventions, using pure Python + Pillow + NumPy + macOS iconutil.

Design: Studio Loft + Logo Option A (阁楼桁架 A / Loft A-Frame)
- Architectural minimal A-frame roof chevron (miter apex, crisp flat footings)
- King-post interior vertical loft stud (large/app-icon variants; omitted on 16px tray)
- Warm amber-copper horizontal loft crossbar (#D97736 dark / #B85C22 light)
"""
from __future__ import annotations

import math
import shutil
import subprocess
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

OUT = Path(__file__).resolve().parent


# ---------------------------------------------------------------------------
# Color helpers
# ---------------------------------------------------------------------------
def hex_rgb(value: str) -> tuple[int, int, int]:
    value = value.lstrip("#")
    return (int(value[0:2], 16), int(value[2:4], 16), int(value[4:6], 16))


def hex_rgba(value: str, alpha: int = 255) -> tuple[int, int, int, int]:
    r, g, b = hex_rgb(value)
    return (r, g, b, alpha)


# ---------------------------------------------------------------------------
# Apple HIG continuous squircle (superellipse n=5) mask + gradient base
# ---------------------------------------------------------------------------
def squircle_sdf(size: int, margin: float, power: float = 4.2) -> np.ndarray:
    """Signed normalized radius field for an Apple-style continuous squircle.
    Values <= 1.0 are inside the tile; 1.0 is the exact boundary.
    """
    half = (size - 2.0 * margin) / 2.0
    coords = (np.arange(size, dtype=np.float32) + 0.5 - size / 2.0) / half
    x, y = np.meshgrid(coords, coords)
    return (np.abs(x) ** power + np.abs(y) ** power) ** (1.0 / power)


def render_app_icon(
    canvas_size: int = 1024,
    margin: float = 100.0,
    *,
    bg_top: str = "#1E1D1A",
    bg_bottom: str = "#121210",
    border_color: str = "#2E2B27",
    highlight_rgba: tuple[int, int, int, int] = (242, 239, 233, 22),
    frame_color: str = "#F2EFE9",
    beam_color: str = "#D97736",
    stud_color: str = "#736E66",
    stud_alpha: int = 235,
    shadow_alpha: int = 92,
    dev_badge: bool = False,
) -> Image.Image:
    """Render a crisp 2x-supersampled Studio Loft Logo Option A app icon."""
    ss = 2
    S = canvas_size * ss
    M = margin * ss

    # 1. Soft Apple-style ambient drop shadow behind the squircle
    sdf = squircle_sdf(S, M)
    px_per_unit = (S - 2.0 * M) / 2.0
    dist_px = (sdf - 1.0) * px_per_unit  # negative inside, positive outside
    mask = np.clip(0.5 - dist_px, 0.0, 1.0)  # anti-aliased alpha in [0, 1]

    shadow_img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    if shadow_alpha > 0:
        sh_arr = np.zeros((S, S, 4), dtype=np.uint8)
        sh_arr[:, :, 3] = (mask * shadow_alpha).astype(np.uint8)
        sh_layer = Image.fromarray(sh_arr)
        # Offset slightly downward like macOS HIG icons
        offset_y = int(round(12 * ss * (canvas_size / 1024.0)))
        blur_r = max(1.0, 18.0 * ss * (canvas_size / 1024.0))
        shifted = Image.new("RGBA", (S, S), (0, 0, 0, 0))
        shifted.paste(sh_layer, (0, offset_y))
        shadow_img = shifted.filter(ImageFilter.GaussianBlur(radius=blur_r))

    # 2. Architectural matte gradient surface + subtle top key light
    yy = np.linspace(0.0, 1.0, S, dtype=np.float32)[:, None]
    t_grad = np.clip((yy * S - M) / max(1.0, S - 2.0 * M), 0.0, 1.0)
    c_top = np.array(hex_rgb(bg_top), dtype=np.float32)
    c_bot = np.array(hex_rgb(bg_bottom), dtype=np.float32)
    rgb = c_top * (1.0 - t_grad[:, :, None]) + c_bot * t_grad[:, :, None]

    # Subtle studio key-light bloom near upper center
    xx = (np.arange(S, dtype=np.float32) - S * 0.5) / (S * 0.55)
    yy_k = (np.arange(S, dtype=np.float32) - S * 0.24) / (S * 0.55)
    gx, gy = np.meshgrid(xx, yy_k)
    glow = np.exp(-(gx * gx + gy * gy) * 1.6) * 7.5
    rgb = np.clip(rgb + glow[:, :, None], 0, 255)

    # Subtle 1px-equiv architectural border ring inside the squircle edge
    border_w = max(2.0, 3.0 * ss * (canvas_size / 1024.0))
    in_border = np.clip((dist_px + border_w) / 1.5, 0.0, 1.0) * mask
    b_rgb = np.array(hex_rgb(border_color), dtype=np.float32)
    rgb = rgb * (1.0 - in_border[:, :, None] * 0.92) + b_rgb * (in_border[:, :, None] * 0.92)

    # Ultra-subtle top rim specular catchlight
    top_rim = (
        np.clip((dist_px + border_w * 1.35) / 1.5, 0.0, 1.0)
        * mask
        * np.clip(1.0 - t_grad * 4.5, 0.0, 1.0)
    )
    hl_rgb = np.array(highlight_rgba[:3], dtype=np.float32)
    hl_strength = (highlight_rgba[3] / 255.0) * top_rim[:, :, None]
    rgb = rgb * (1.0 - hl_strength) + hl_rgb * hl_strength

    tile_arr = np.zeros((S, S, 4), dtype=np.uint8)
    tile_arr[:, :, :3] = np.clip(rgb, 0, 255).astype(np.uint8)
    tile_arr[:, :, 3] = (mask * 255.0).astype(np.uint8)
    tile_img = Image.fromarray(tile_arr)

    comp = Image.alpha_composite(shadow_img, tile_img)

    # 3. Draw Logo Option A · 阁楼桁架 A (Loft A-Frame) on normalized tile space
    # Tile interior spans [M, S - M], side length L = S - 2*M
    L = S - 2.0 * M

    def pt(nx: float, ny: float) -> tuple[float, float]:
        """Map normalized tile coordinates in [0, 64] to supersampled pixels."""
        return (M + (nx / 64.0) * L, M + (ny / 64.0) * L)

    mark = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    draw = ImageDraw.Draw(mark)

    # Exact architectural A-frame coordinates on 64x64 tile:
    # Outer gable triangle: apex (32, 11.5), base feet y = 51.5, outer foot x = 13.5 / 50.5
    # Slope dx/dy = 18.5 / 40.0 = 0.4625 -> miter angle ~24.8 deg (classic steep Scandinavian/industrial loft!)
    # Beam thickness perpendicular to slope = 6.2 -> horizontal thickness = 6.2 / cos(24.8 deg) = 6.83
    apex_y = 11.5
    base_y = 51.5
    outer_half_w = 19.0
    slope = outer_half_w / (base_y - apex_y)  # dx / dy = 0.475
    cos_a = 1.0 / math.sqrt(1.0 + slope * slope)
    rafter_w = 6.0  # perpendicular thickness
    horiz_w = rafter_w / cos_a  # horizontal cut width at feet & along y
    inner_apex_y = apex_y + horiz_w / slope  # exact geometric miter inner apex!

    # Crossbar (warm amber-copper loft girder) — refined architectural proportion
    beam_top = 37.2
    beam_bot = 41.6

    # 3a. Interior king-post vertical loft stud (warm muted stone)
    # Runs cleanly from just inside the miter apex down into the top of the amber-copper crossbar
    stud_half = 1.25
    draw.rectangle(
        [pt(32.0 - stud_half, inner_apex_y - 1.2), pt(32.0 + stud_half, beam_top + 1.0)],
        fill=hex_rgba(stud_color, stud_alpha),
    )

    # 3b. Horizontal amber-copper loft crossbar
    def outer_x_at(y: float) -> float:
        return slope * (y - apex_y)

    beam_inset = 1.8
    beam_poly = [
        pt(32.0 - outer_x_at(beam_top) + beam_inset, beam_top),
        pt(32.0 + outer_x_at(beam_top) - beam_inset, beam_top),
        pt(32.0 + outer_x_at(beam_bot) - beam_inset, beam_bot),
        pt(32.0 - outer_x_at(beam_bot) + beam_inset, beam_bot),
    ]
    draw.polygon(beam_poly, fill=hex_rgba(beam_color))

    # 3c. Outer A-Frame Roof Chevron (warm white, miter apex, flat architectural footings)
    left_rafter = [
        pt(32.0, apex_y),
        pt(32.0, inner_apex_y),
        pt(32.0 - outer_half_w + horiz_w, base_y),
        pt(32.0 - outer_half_w, base_y),
    ]
    right_rafter = [
        pt(32.0, apex_y),
        pt(32.0 + outer_half_w, base_y),
        pt(32.0 + outer_half_w - horiz_w, base_y),
        pt(32.0, inner_apex_y),
    ]
    draw.polygon(left_rafter, fill=hex_rgba(frame_color))
    draw.polygon(right_rafter, fill=hex_rgba(frame_color))

    # Crisp copper crossbar inner span
    def inner_x_at(y: float) -> float:
        return max(0.0, outer_x_at(y) - horiz_w)

    beam_inner_poly = [
        pt(32.0 - inner_x_at(beam_top) - 0.35, beam_top),
        pt(32.0 + inner_x_at(beam_top) + 0.35, beam_top),
        pt(32.0 + inner_x_at(beam_bot) + 0.35, beam_bot),
        pt(32.0 - inner_x_at(beam_bot) - 0.35, beam_bot),
    ]
    draw.polygon(beam_inner_poly, fill=hex_rgba(beam_color))

    comp = Image.alpha_composite(comp, mark)

    # Optional crisp DEV corner pill badge for icon-dev.png / icon-dev-mac.png
    if dev_badge:
        from PIL import ImageFont

        badge = Image.new("RGBA", (S, S), (0, 0, 0, 0))
        bd = ImageDraw.Draw(badge)
        rx0, ry0 = pt(37.5, 47.0)
        rx1, ry1 = pt(60.5, 59.0)
        rad = (3.4 / 64.0) * L
        bd.rounded_rectangle(
            [rx0, ry0, rx1, ry1],
            radius=rad,
            fill=hex_rgba("#D97736", 250),
            outline=hex_rgba("#121210", 230),
            width=max(2, int(round((1.0 / 64.0) * L))),
        )
        font_size = max(10, int(round((ry1 - ry0) * 0.62)))
        font = None
        for fp in (
            "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
            "/System/Library/Fonts/HelveticaNeue.ttc",
            "/System/Library/Fonts/SFNS.ttf",
        ):
            if Path(fp).exists():
                font = ImageFont.truetype(fp, font_size)
                break
        if font is None:
            font = ImageFont.load_default()
        cx, cy = (rx0 + rx1) / 2.0, (ry0 + ry1) / 2.0
        bd.text((cx, cy), "DEV", fill=hex_rgba("#121210"), font=font, anchor="mm")
        comp = Image.alpha_composite(comp, badge)

    return comp.resize((canvas_size, canvas_size), Image.Resampling.LANCZOS)


# ---------------------------------------------------------------------------
# macOS Menu Bar Template PNG (22x14 @1x, 44x28 @2x) — Pure Black + Alpha
# Simplified A-frame + horizontal beam (omitting thin vertical stud!)
# ---------------------------------------------------------------------------
def render_tray_template(width: int, height: int) -> Image.Image:
    ss = 8
    W, H = width * ss, height * ss
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    # Proportions centered inside 22x14 (scale = height / 14.0)
    sc = H / 14.0
    cx = W / 2.0

    # A-frame spanning y in [1.1, 12.9] (11.8pt tall), outer feet span 12.6pt wide
    apex_y = 1.1 * sc
    base_y = 12.9 * sc
    half_w = 6.3 * sc
    slope = half_w / (base_y - apex_y)
    cos_a = 1.0 / math.sqrt(1.0 + slope * slope)
    rafter_w = 1.85 * sc
    horiz_w = rafter_w / cos_a
    inner_apex_y = apex_y + horiz_w / slope

    black = (0, 0, 0, 255)
    # Outer A-frame rafters
    draw.polygon(
        [
            (cx, apex_y),
            (cx, inner_apex_y),
            (cx - half_w + horiz_w, base_y),
            (cx - half_w, base_y),
        ],
        fill=black,
    )
    draw.polygon(
        [
            (cx, apex_y),
            (cx + half_w, base_y),
            (cx + half_w - horiz_w, base_y),
            (cx, inner_apex_y),
        ],
        fill=black,
    )

    # Crisp horizontal loft beam (no interior vertical stud at 14-16px!)
    beam_top = 8.4 * sc
    beam_bot = 10.15 * sc
    dx_t = slope * (beam_top - apex_y)
    dx_b = slope * (beam_bot - apex_y)
    draw.polygon(
        [
            (cx - dx_t, beam_top),
            (cx + dx_t, beam_top),
            (cx + dx_b, beam_bot),
            (cx - dx_b, beam_bot),
        ],
        fill=black,
    )

    out = img.resize((width, height), Image.Resampling.LANCZOS)
    # Guarantee macOS template convention: pure RGB (0, 0, 0) on every pixel; shape lives strictly in alpha!
    arr = np.array(out)
    arr[:, :, 0] = 0
    arr[:, :, 1] = 0
    arr[:, :, 2] = 0
    return Image.fromarray(arr)


# ---------------------------------------------------------------------------
# SVG generators (exact matching architectural geometry)
# ---------------------------------------------------------------------------
def build_app_tile_svg(
    *,
    bg_top: str = "#1E1D1A",
    bg_bottom: str = "#121210",
    border_color: str = "#2E2B27",
    frame_color: str = "#F2EFE9",
    beam_color: str = "#D97736",
    stud_color: str = "#736E66",
) -> str:
    """Square 64x64 Studio Loft Logo Option A SVG (full-color tile mark for UI chrome)."""
    return f"""<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64" fill="none">
  <defs>
    <linearGradient id="loft-bg" x1="32" y1="2" x2="32" y2="62" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="{bg_top}" />
      <stop offset="100%" stop-color="{bg_bottom}" />
    </linearGradient>
  </defs>
  <rect x="2" y="2" width="60" height="60" rx="14" fill="url(#loft-bg)" stroke="{border_color}" stroke-width="1.5" />
  <!-- Interior king-post loft stud -->
  <rect x="30.75" y="22.8" width="2.5" height="15.0" fill="{stud_color}" opacity="0.92" />
  <!-- Horizontal amber-copper loft crossbar -->
  <polygon points="20.4,37.2 43.6,37.2 45.6,41.6 18.4,41.6" fill="{beam_color}" />
  <!-- Architectural A-frame roof chevron (miter apex, level footings) -->
  <polygon points="32,12.5 32,25.2 19.6,50.5 13.5,50.5" fill="{frame_color}" />
  <polygon points="32,12.5 50.5,50.5 44.4,50.5 32,25.2" fill="{frame_color}" />
  <!-- Clean copper crossbar inner join -->
  <polygon points="23.6,37.2 40.4,37.2 42.4,41.6 21.6,41.6" fill="{beam_color}" />
</svg>
"""


def build_mark_only_svg(
    *,
    frame_color: str,
    beam_color: str,
    stud_color: str | None = None,
) -> str:
    """Transparent-background Logo Option A mark SVG (for light/dark surfaces or monochrome)."""
    stud_el = (
        f'  <rect x="30.4" y="21.0" width="3.2" height="16.5" fill="{stud_color}" opacity="0.9" />\n'
        if stud_color
        else ""
    )
    return f"""<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64" fill="none">
{stud_el}  <polygon points="17.8,37.0 46.2,37.0 49.4,43.4 14.6,43.4" fill="{beam_color}" />
  <polygon points="32,9.0 32,23.6 17.2,54.0 10.2,54.0" fill="{frame_color}" />
  <polygon points="32,9.0 53.8,54.0 46.8,54.0 32,23.6" fill="{frame_color}" />
  <polygon points="21.2,37.0 42.8,37.0 45.4,43.4 18.6,43.4" fill="{beam_color}" />
</svg>
"""


# ---------------------------------------------------------------------------
# macOS .icns and Windows .ico assembly
# ---------------------------------------------------------------------------
def build_icns(src_1024: Image.Image, dest: Path) -> None:
    with tempfile.TemporaryDirectory(prefix="loft-iconset-") as tmp:
        iconset = Path(tmp) / "AppIcon.iconset"
        iconset.mkdir()
        specs = [
            ("icon_16x16.png", 16),
            ("icon_16x16@2x.png", 32),
            ("icon_32x32.png", 32),
            ("icon_32x32@2x.png", 64),
            ("icon_128x128.png", 128),
            ("icon_128x128@2x.png", 256),
            ("icon_256x256.png", 256),
            ("icon_256x256@2x.png", 512),
            ("icon_512x512.png", 512),
            ("icon_512x512@2x.png", 1024),
        ]
        for fname, px in specs:
            src_1024.resize((px, px), Image.Resampling.LANCZOS).save(iconset / fname, "PNG")
        subprocess.run(
            ["iconutil", "-c", "icns", str(iconset), "-o", str(dest)],
            check=True,
        )


def build_ico(src_1024: Image.Image, dest: Path) -> None:
    sizes = [(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)]
    src_1024.save(dest, format="ICO", sizes=sizes)


# ---------------------------------------------------------------------------
# Main asset pipeline
# ---------------------------------------------------------------------------
def main() -> None:
    # Directory layout mirroring exact upstream target paths (plus clean SVG marks)
    dirs = [
        OUT / "resources",
        OUT / "resources/build",
        OUT / "resources/app-icons",
        OUT / "resources/tray",
        OUT / "src/renderer/src/assets/app-icons",
        OUT / "svg-variants",
        OUT / "native",
    ]
    for d in dirs:
        d.mkdir(parents=True, exist_ok=True)

    # 1. Primary Studio Loft Dark (Charcoal + Warm White + Amber-Copper) — Default ('classic')
    dark_mac_1024 = render_app_icon(
        1024,
        margin=100.0,
        bg_top="#1E1D1A",
        bg_bottom="#121210",
        border_color="#2E2B27",
        highlight_rgba=(242, 239, 233, 24),
        frame_color="#F2EFE9",
        beam_color="#D97736",
        stud_color="#736E66",
    )
    dark_mac_1024.save(OUT / "resources/build/icon.png", "PNG")
    dark_mac_1024.resize((256, 256), Image.Resampling.LANCZOS).save(OUT / "resources/icon.png", "PNG")
    build_icns(dark_mac_1024, OUT / "resources/build/icon.icns")
    shutil.copyfile(OUT / "resources/build/icon.icns", OUT / "native/AppIcon.icns")
    build_ico(dark_mac_1024, OUT / "resources/build/icon.ico")

    # Dev variants (256x256)
    dev_mac_256 = render_app_icon(
        256,
        margin=25.0,
        bg_top="#1E1D1A",
        bg_bottom="#121210",
        border_color="#2E2B27",
        frame_color="#F2EFE9",
        beam_color="#D97736",
        stud_color="#736E66",
        dev_badge=True,
    )
    dev_mac_256.save(OUT / "resources/icon-dev-mac.png", "PNG")

    dev_std_256 = render_app_icon(
        256,
        margin=18.0,
        bg_top="#1E1D1A",
        bg_bottom="#121210",
        border_color="#2E2B27",
        frame_color="#F2EFE9",
        beam_color="#D97736",
        stud_color="#736E66",
        dev_badge=True,
    )
    dev_std_256.save(OUT / "resources/icon-dev.png", "PNG")

    # 2. Studio Loft Light / Paper variant (replaces 'watercolor' slot: orca-watercolor*.png & preview)
    light_mac_1024 = render_app_icon(
        1024,
        margin=100.0,
        bg_top="#F6F3EE",
        bg_bottom="#EDE9E1",
        border_color="#DFD9CE",
        highlight_rgba=(255, 255, 255, 160),
        frame_color="#1C1A17",
        beam_color="#B85C22",
        stud_color="#8F887D",
        shadow_alpha=68,
    )
    light_mac_1024.save(OUT / "resources/app-icons/orca-watercolor-mac.png", "PNG")

    light_std_1024 = render_app_icon(
        1024,
        margin=72.0,
        bg_top="#F6F3EE",
        bg_bottom="#EDE9E1",
        border_color="#DFD9CE",
        highlight_rgba=(255, 255, 255, 160),
        frame_color="#1C1A17",
        beam_color="#B85C22",
        stud_color="#8F887D",
        shadow_alpha=68,
    )
    light_std_1024.save(OUT / "resources/app-icons/orca-watercolor.png", "PNG")
    light_mac_1024.resize((256, 256), Image.Resampling.LANCZOS).save(
        OUT / "src/renderer/src/assets/app-icons/orca-watercolor-preview.webp",
        "WEBP",
        lossless=True,
    )

    # 3. Studio Loft Copper variant (replaces 'blue' slot: orca-blue.png & preview)
    copper_1024 = render_app_icon(
        1024,
        margin=100.0,
        bg_top="#D97736",
        bg_bottom="#A64E19",
        border_color="#E58847",
        highlight_rgba=(255, 245, 235, 65),
        frame_color="#F2EFE9",
        beam_color="#1E1D1A",
        stud_color="#F2EFE9",
        stud_alpha=120,
        shadow_alpha=88,
    )
    copper_1024.save(OUT / "resources/app-icons/orca-blue.png", "PNG")
    copper_1024.resize((256, 256), Image.Resampling.LANCZOS).save(
        OUT / "src/renderer/src/assets/app-icons/orca-blue-preview.webp",
        "WEBP",
        lossless=True,
    )

    # Also save dark preview webp (for clean favicon / optional preview use)
    dark_mac_1024.resize((256, 256), Image.Resampling.LANCZOS).save(
        OUT / "src/renderer/src/assets/app-icons/studio-dark-preview.webp",
        "WEBP",
        lossless=True,
    )

    # 4. macOS Tray / Menu Bar Template PNGs (22x14 @1x, 44x28 @2x — pure black + alpha)
    tray_1x = render_tray_template(22, 14)
    tray_2x = render_tray_template(44, 28)
    tray_1x.save(OUT / "resources/tray/orca-menu-barTemplate.png", "PNG")
    tray_2x.save(OUT / "resources/tray/orca-menu-barTemplate@2x.png", "PNG")

    # 5. SVG brand assets
    (OUT / "resources/logo.svg").write_text(build_app_tile_svg(), encoding="utf-8")
    (OUT / "svg-variants/loft-tile-dark.svg").write_text(build_app_tile_svg(), encoding="utf-8")
    (OUT / "svg-variants/loft-tile-light.svg").write_text(
        build_app_tile_svg(
            bg_top="#F6F3EE",
            bg_bottom="#EDE9E1",
            border_color="#DFD9CE",
            frame_color="#1C1A17",
            beam_color="#B85C22",
            stud_color="#8F887D",
        ),
        encoding="utf-8",
    )
    (OUT / "svg-variants/loft-mark-dark.svg").write_text(
        build_mark_only_svg(frame_color="#F2EFE9", beam_color="#D97736", stud_color="#736E66"),
        encoding="utf-8",
    )
    (OUT / "svg-variants/loft-mark-light.svg").write_text(
        build_mark_only_svg(frame_color="#1C1A17", beam_color="#B85C22", stud_color="#8F887D"),
        encoding="utf-8",
    )
    (OUT / "svg-variants/loft-mark-mono-template.svg").write_text(
        build_mark_only_svg(frame_color="currentColor", beam_color="currentColor", stud_color=None),
        encoding="utf-8",
    )
    print("Generated all Logo Option A assets successfully.")


if __name__ == "__main__":
    main()
