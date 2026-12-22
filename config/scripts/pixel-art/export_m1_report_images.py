"""Export integer-upscaled M1 review screenshots and side-by-side reference comparison.

Reads fixture PNGs rendered by headless Chromium (`pnpm fixtures:shot`) and writes
clean review deliverables into /Users/yuzheng/agent-loft/reports/living-pixel-tower/art/m1/.
"""

from __future__ import annotations

import json
from pathlib import Path
from PIL import Image, ImageDraw

from pixel_canvas import hex_to_rgba

OUT_DIR = Path("/Users/yuzheng/agent-loft/reports/living-pixel-tower/art/m1")
REFERENCE_PNG = Path("/Users/yuzheng/agent-loft/reports/living-pixel-tower/reference.png")


def nearest_scale(img: Image.Image, factor: int) -> Image.Image:
    return img.resize((img.width * factor, img.height * factor), Image.Resampling.NEAREST)


def render_indexed_sprite(
    sprite: dict[str, object],
    palette: dict[str, str],
    slot_map: dict[str, str] | None = None,
) -> Image.Image:
    w = int(sprite["w"])  # type: ignore[arg-type]
    h = int(sprite["h"])  # type: ignore[arg-type]
    legend: dict[str, str] = sprite["legend"]  # type: ignore[assignment]
    rows: list[str] = sprite["rows"]  # type: ignore[assignment]
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    px = img.load()
    assert px is not None
    for y, row in enumerate(rows):
        for x, ch in enumerate(row):
            if ch == ".":
                continue
            tok = legend.get(ch)
            if not tok:
                continue
            resolved = slot_map.get(tok, tok) if slot_map else tok
            color = palette.get(resolved, "")
            if color:
                px[x, y] = hex_to_rgba(color)
    return img


def build_people_pixel_zoom(repo_root: Path) -> Image.Image:
    """Crisp 6x nearest-neighbor zoom sheet of all 5 hero portraits + seated side/front."""
    assets = repo_root / "src/renderer/src/assets/pixel-tower"
    palette = json.loads((assets / "palette.json").read_text())["palette"]
    parts = json.loads((assets / "people-parts.json").read_text())["sprites"]
    roster = json.loads((assets / "people-roster.json").read_text())["roster"]

    heroes = ["R3", "L2", "D1", "N1", "E1"]
    bgs = {
        "R3": (220, 210, 245, 255),
        "L2": (230, 220, 248, 255),
        "D1": (212, 236, 232, 255),
        "N1": (248, 221, 216, 255),
        "E1": (248, 234, 200, 255),
    }
    scale = 6
    cell_w = 32 * scale + 24
    row_h = 40 * scale + 28
    canvas = Image.new("RGBA", (cell_w * 5 + 32, row_h * 2 + 40), (248, 245, 238, 255))

    for idx, hero in enumerate(heroes):
        colors = roster[hero]["colors"]
        x0 = 16 + idx * cell_w
        # Row 0: 32x32 portrait at 6x (192x192)
        bg_box = Image.new("RGBA", (32 * scale, 32 * scale), bgs[hero])
        canvas.paste(bg_box, (x0, 20))
        port = nearest_scale(render_indexed_sprite(parts[f"portrait:{hero}"], palette, colors), scale)
        canvas.alpha_composite(port, (x0, 20))

        # Row 1: seated typing (front for R3, right for L2/N1, left mirrored for D1/E1) at 6x
        if hero == "R3":
            s_key = f"seated-front:{hero}:typing"
        elif hero == "E1":
            s_key = f"seated-right:{hero}:raise-hand"
        else:
            s_key = f"seated-right:{hero}:typing"
        seat = render_indexed_sprite(parts[s_key], palette, colors)
        if hero in ("D1", "E1"):
            seat = seat.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
        seat_z = nearest_scale(seat, scale)
        canvas.alpha_composite(seat_z, (x0 + (32 * scale - seat_z.width) // 2, row_h + 16))

    return canvas


def build_side_by_side(ref_path: Path, m1_path: Path) -> Image.Image:
    """Side-by-side comparison: reference building crop (left) vs M1 rendered tower (right)."""
    ref = Image.open(ref_path).convert("RGBA")
    # Crop left building region of reference.png (~69% width, excluding top browser header)
    ref_crop = ref.crop((10, 74, int(ref.width * 0.708), ref.height - 8))
    m1 = Image.open(m1_path).convert("RGBA")

    target_h = max(ref_crop.height, m1.height)
    # Integer-nearest scale M1 if smaller than target_h, otherwise keep crisp aspect
    if m1.height * 2 <= target_h + 120:
        m1_disp = nearest_scale(m1, 2)
    else:
        m1_disp = m1

    ref_ratio = m1_disp.height / ref_crop.height
    ref_disp = ref_crop.resize(
        (int(round(ref_crop.width * ref_ratio)), m1_disp.height),
        Image.Resampling.LANCZOS,
    )

    pad = 24
    out_w = ref_disp.width + m1_disp.width + pad * 3
    out_h = m1_disp.height + pad * 2
    out = Image.new("RGBA", (out_w, out_h), (244, 240, 232, 255))
    out.paste(ref_disp, (pad, pad))
    out.paste(m1_disp, (pad * 2 + ref_disp.width, pad))
    draw = ImageDraw.Draw(out)
    draw.rectangle([pad - 1, pad - 1, pad + ref_disp.width, pad + ref_disp.height], outline=(120, 100, 90, 255))
    draw.rectangle(
        [pad * 2 + ref_disp.width - 1, pad - 1, pad * 2 + ref_disp.width + m1_disp.width, pad + m1_disp.height],
        outline=(111, 87, 178, 255),
    )
    return out


def main() -> None:
    repo_root = Path(__file__).resolve().parents[3]
    src_dir = repo_root / ".cache/fixtures/r3"
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    copies = [
        ("loft__scene__tower-scene--reference.light.png", "tower-full-light.png", 2),
        ("loft__scene__tower-scene--reference.dark.png", "tower-full-dark.png", 2),
        ("loft__scene__tower-scene--referenceSelected.light.png", "tower-selected-light.png", 0),
        ("loft__scene__tower-scene--commanderFloor.light.png", "commander-floor-light.png", 2),
        ("loft__scene__tower-scene--regularFloor.light.png", "regular-floor-light.png", 2),
        ("lib__pixel-people__pixel-people--heroSheet.light.png", "people-sheet-light.png", 0),
        ("lib__pixel-people__pixel-people--heroSheet.dark.png", "people-sheet-dark.png", 0),
    ]

    for src_name, dst_name, zoom_factor in copies:
        src = src_dir / src_name
        img = Image.open(src).convert("RGBA")
        img.save(OUT_DIR / dst_name)
        if zoom_factor > 1:
            stem = dst_name.replace(".png", f"-{zoom_factor}x.png")
            nearest_scale(img, zoom_factor).save(OUT_DIR / stem)

    build_people_pixel_zoom(repo_root).save(OUT_DIR / "people-pixel-zoom.png")
    if REFERENCE_PNG.exists():
        build_side_by_side(REFERENCE_PNG, OUT_DIR / "tower-full-light.png").save(
            OUT_DIR / "compare-reference-vs-m1.png"
        )
    print(f"Exported M1 review images to {OUT_DIR}")


if __name__ == "__main__":
    main()
