"""Export 2x nearest-neighbor visual verification PNGs for Dark Theme Night Exterior strips.

Reads live headless fixture renders from `.cache/fixtures/` and writes into:
  /Users/yuzheng/agent-loft/reports/living-pixel-tower/art/night-exterior/
    - roof-ground-light-vs-dark-2x.png
    - tower-full-dark-2x.png
    - tower-full-light-2x.png
"""

from __future__ import annotations

from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[3]
FIXTURES_DIR = ROOT / ".cache/fixtures"
REPORT_DIR = Path("/Users/yuzheng/agent-loft/reports/living-pixel-tower/art/night-exterior")

TOWER_W_2X = 384 * 2
ROOF_H_2X = 32 * 2
FLOOR_H_2X = 160 * 2
GROUND_H_2X = 24 * 2
TOTAL_H_2X = ROOF_H_2X + FLOOR_H_2X * 2 + GROUND_H_2X

# Real app stage backgrounds from tower.css (`--tower-stage-bg`).
STAGE_DARK = (21, 19, 29)  # #15131D
STAGE_LIGHT = (246, 245, 250)  # #F6F5FA
OUTLINE_RGB = (46, 32, 43)  # #2E202B


def find_fixture(name: str) -> Path:
    matches = list(FIXTURES_DIR.rglob(name))
    if not matches:
        raise FileNotFoundError(f"Missing fixture screenshot: {name}")
    return matches[0]


def locate_tower_2x(im: Image.Image) -> tuple[int, int]:
    """Locate the top-left (x, y) of the 768x752 pixelScale=2 stacked tower."""
    rgb = im.convert("RGB")
    px = rgb.load()
    w, h = rgb.size
    # Top of 2F cutaway beam sits at y_tower + ROOF_H_2X (y+64):
    # solid #2E202B outline at y, wf1 #CE925C at y+2, inner ceiling outline at y+14, and left column wf1 at y+24.
    for y in range(ROOF_H_2X, h - FLOOR_H_2X * 2 - GROUND_H_2X + 1):
        for x in range(w - TOWER_W_2X + 1):
            if (
                px[x + 4, y] == OUTLINE_RGB
                and px[x + 200, y] == OUTLINE_RGB
                and px[x + 560, y] == OUTLINE_RGB
                and px[x + 4, y + 2] == (206, 146, 92)
                and px[x + 200, y + 2] == (206, 146, 92)
                and px[x + 200, y + 14] == OUTLINE_RGB
                and px[x + 4, y + 24] == (206, 146, 92)
            ):
                return x, y - ROOF_H_2X
    raise RuntimeError(f"Could not locate 2x tower inside {w}x{h} screenshot")


def replace_stage_bg(
    im: Image.Image, src_bg: tuple[int, int, int], dst_bg: tuple[int, int, int]
) -> Image.Image:
    """Replace outer transparent-over-fixture-background pixels with the real app stage color."""
    out = im.convert("RGB").copy()
    px = out.load()
    w, h = out.size
    for y in range(h):
        for x in range(w):
            if px[x, y] == src_bg:
                px[x, y] = dst_bg
    return out


def export_full_tower(src: Path, dst: Path, stage_bg: tuple[int, int, int]) -> tuple[Image.Image, Image.Image]:
    raw = Image.open(src).convert("RGB")
    corner_bg = raw.getpixel((0, 0))
    tx, ty = locate_tower_2x(raw)
    tower = raw.crop((tx, ty, tx + TOWER_W_2X, ty + TOTAL_H_2X))
    tower_staged = replace_stage_bg(tower, corner_bg, stage_bg)

    pad = 20
    canvas = Image.new("RGB", (TOWER_W_2X + pad * 2, TOTAL_H_2X + pad * 2), stage_bg)
    canvas.paste(tower_staged, (pad, pad))
    canvas.save(dst)
    print(f"  wrote {dst.name:36s} ({canvas.size[0]}x{canvas.size[1]})")

    roof = tower_staged.crop((0, 0, TOWER_W_2X, ROOF_H_2X))
    ground = tower_staged.crop((0, ROOF_H_2X + FLOOR_H_2X * 2, TOWER_W_2X, TOTAL_H_2X))
    return roof, ground


def export_side_by_side_strips(
    roof_light: Image.Image,
    ground_light: Image.Image,
    roof_dark: Image.Image,
    ground_dark: Image.Image,
    dst: Path,
) -> None:
    # Side-by-side 2x strips (768px each) + 4x zoomed detail crops (skylight, planter, stoop, stone+bush)
    pad = 24
    col_gap = 24
    col_w = TOWER_W_2X + 24
    header_h = 40
    strip_label_h = 20
    panel_pad = 12
    panel_h = panel_pad + strip_label_h + ROOF_H_2X + 16 + strip_label_h + GROUND_H_2X + panel_pad

    # 4x close-ups (2x source scaled 2x nearest-neighbor -> 4x native art pixels)
    details = [
        ("Skylight (Light vs Dark, 4x)", (156 * 2, 2 * 2, 228 * 2, 32 * 2), True),
        ("Roof Planter & Tiles (4x)", (24 * 2, 2 * 2, 92 * 2, 32 * 2), True),
        ("Entrance Stoop & Plinth (4x)", (146 * 2, 0, 238 * 2, 24 * 2), False),
        ("Stone Masonry & Bushes (4x)", (8 * 2, 0, 96 * 2, 24 * 2), False),
    ]
    zoom_row_h = 26 + 32 * 4 + 10 + 32 * 4 + 16

    out_w = pad * 2 + col_w * 2 + col_gap
    out_h = pad + header_h + panel_h + 24 + zoom_row_h + pad

    canvas = Image.new("RGB", (out_w, out_h), (24, 22, 32))
    draw = ImageDraw.Draw(canvas)
    draw.text(
        (pad, pad + 6),
        "Living Pixel Tower - Roof & Ground Exterior Strips: Light (Day) vs Dark (Evening Dusk, 2x Nearest-Neighbor)",
        fill=(242, 240, 250),
    )
    draw.line([(pad, pad + header_h - 6), (out_w - pad, pad + header_h - 6)], fill=(62, 56, 82), width=1)

    y0 = pad + header_h
    panels = [
        ("LIGHT THEME (DAY) - #F6F5FA stage (byte-identical)", STAGE_LIGHT, (38, 32, 50), roof_light, ground_light),
        ("DARK THEME (EVENING DUSK) - #15131D stage", STAGE_DARK, (236, 234, 246), roof_dark, ground_dark),
    ]
    for idx, (title, bg, fg, roof_im, ground_im) in enumerate(panels):
        x0 = pad + idx * (col_w + col_gap)
        draw.rectangle([x0, y0, x0 + col_w, y0 + panel_h], fill=bg, outline=(72, 66, 94), width=1)
        draw.text((x0 + panel_pad, y0 + panel_pad), f"{title} | Roof (384x32 @ 2x)", fill=fg)
        ry = y0 + panel_pad + strip_label_h
        canvas.paste(roof_im, (x0 + panel_pad, ry))
        gy_label = ry + ROOF_H_2X + 16
        draw.text((x0 + panel_pad, gy_label), "Ground Foundation & Stoop (384x24 @ 2x)", fill=fg)
        canvas.paste(ground_im, (x0 + panel_pad, gy_label + strip_label_h))

    zy = y0 + panel_h + 24
    draw.text(
        (pad, zy),
        "4x Nearest-Neighbor Detail Crops (Top: Light Day | Bottom: Dark Dusk)",
        fill=(226, 222, 240),
    )
    cur_x = pad
    gap_z = 22
    for label, box, is_roof in details:
        src_l = roof_light if is_roof else ground_light
        src_d = roof_dark if is_roof else ground_dark
        crop_l = src_l.crop(box)
        crop_d = src_d.crop(box)
        z_l = crop_l.resize((crop_l.width * 2, crop_l.height * 2), Image.Resampling.NEAREST)
        z_d = crop_d.resize((crop_d.width * 2, crop_d.height * 2), Image.Resampling.NEAREST)

        draw.text((cur_x, zy + 20), label, fill=(196, 192, 214))
        top_y = zy + 38
        canvas.paste(z_l, (cur_x, top_y))
        draw.rectangle([cur_x - 1, top_y - 1, cur_x + z_l.width, top_y + z_l.height], outline=(110, 106, 134), width=1)
        bot_y = top_y + z_l.height + 10
        canvas.paste(z_d, (cur_x, bot_y))
        draw.rectangle([cur_x - 1, bot_y - 1, cur_x + z_d.width, bot_y + z_d.height], outline=(138, 124, 186), width=1)
        cur_x += z_l.width + gap_z

    canvas.save(dst)
    print(f"  wrote {dst.name:36s} ({canvas.size[0]}x{canvas.size[1]})")


def main() -> None:
    REPORT_DIR.mkdir(parents=True, exist_ok=True)
    ref_dark = find_fixture("loft__scene__tower-scene--reference.dark.png")
    ref_light = find_fixture("loft__scene__tower-scene--reference.light.png")

    roof_dark, ground_dark = export_full_tower(ref_dark, REPORT_DIR / "tower-full-dark-2x.png", STAGE_DARK)
    roof_light, ground_light = export_full_tower(ref_light, REPORT_DIR / "tower-full-light-2x.png", STAGE_LIGHT)
    export_side_by_side_strips(
        roof_light,
        ground_light,
        roof_dark,
        ground_dark,
        REPORT_DIR / "roof-ground-light-vs-dark-2x.png",
    )


if __name__ == "__main__":
    main()
