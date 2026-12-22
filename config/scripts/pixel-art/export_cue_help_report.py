"""Verify `help` SceneCue geometry across all 6 seats & 20 frames and export visual report PNGs.

Outputs into the directory passed via --out-dir:
  - help-vs-question-light-2x.png  (Before/After 2x nearest-neighbor + 4x zoomed inset)
  - help-vs-question-dark-2x.png   (Before/After 2x nearest-neighbor + 4x zoomed inset in dark dusk)
  - help-geometry-proof.png        (2x real floors overlaid with blue hit, green 44x12 plate,
                                    orange status bubble, and cyan 16x15 help cue bbox)
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[3]
ASSETS_DIR = ROOT / "src/renderer/src/assets/pixel-tower"
DEFAULT_FIXTURES_DIR = ROOT / ".cache/fixtures"

FLOOR_W = 384
FLOOR_H = 160
PLATE_W = 44
PLATE_H = 12
BUBBLE_SIZE = 16
HELP_W = 16
HELP_H = 15
HELP_PILL_H = 12
HELP_BOB_OFFSET = (3, 2, 1, 1, 2, 2, 3, 2, 2, 1, 1, 2, 2, 3, 2, 2, 1, 1, 1, 0)

Rect = tuple[int, int, int, int]  # (x, y, w, h)


def rects_overlap(a: Rect, b: Rect) -> bool:
    return not (
        a[0] + a[2] <= b[0]
        or b[0] + b[2] <= a[0]
        or a[1] + a[3] <= b[1]
        or b[1] + b[3] <= a[1]
    )


def rect_contains(outer: Rect, inner: Rect) -> bool:
    return (
        inner[0] >= outer[0]
        and inner[1] >= outer[1]
        and inner[0] + inner[2] <= outer[0] + outer[2]
        and inner[1] + inner[3] <= outer[1] + outer[3]
    )


def rect_gap(a: Rect, b: Rect) -> int:
    dx = max(b[0] - (a[0] + a[2]), a[0] - (b[0] + b[2]), 0)
    dy = max(b[1] - (a[1] + a[3]), a[1] - (b[1] + b[3]), 0)
    return max(dx, dy)


def resolve_help_boxes(layouts: dict[str, object]) -> tuple[list[Rect], Rect]:
    reg_draws = layouts["regularSeatsDraw"]
    cmd_draw = layouts["commanderDraw"]
    reg_boxes: list[Rect] = []
    for d in reg_draws:
        is_right = d["facing"] == "right"
        hx = d["bubbleX"] + 19 if is_right else d["bubbleX"] - 3 - HELP_W
        hy = d["bubbleY"] + 1
        reg_boxes.append((hx, hy, HELP_W, HELP_H))
    cmd_box: Rect = (178, cmd_draw["bubbleY"] + 1, HELP_W, HELP_H)
    return reg_boxes, cmd_box


def verify_all_frames() -> list[dict[str, object]]:
    layouts = json.loads((ASSETS_DIR / "scene-layouts.json").read_text(encoding="utf-8"))
    sprites = json.loads((ASSETS_DIR / "scene-sprites.json").read_text(encoding="utf-8"))["sprites"]
    anchors = layouts["anchors"]
    reg_seats = anchors["regularSeats"]
    reg_draws = layouts["regularSeatsDraw"]
    cmd_seat = anchors["commanderSeat"]
    cmd_draw = layouts["commanderDraw"]
    cmd_board = anchors["commanderBoard"]

    reg_hits: list[Rect] = [
        (s["hit"]["x"], s["hit"]["y"], s["hit"]["width"], s["hit"]["height"]) for s in reg_seats
    ]
    reg_zones: list[Rect] = [
        (s["plate"]["x"] - PLATE_W // 2, s["plate"]["y"], PLATE_W, PLATE_H) for s in reg_seats
    ]
    reg_bubbles: list[Rect] = [(d["bubbleX"], d["bubbleY"], BUBBLE_SIZE, BUBBLE_SIZE) for d in reg_draws]
    reg_helps, cmd_help = resolve_help_boxes(layouts)

    rows: list[dict[str, object]] = []

    # Check all 20 frames stay inside declared 16x15 box
    for step, bob in enumerate(HELP_BOB_OFFSET):
        outer_phase = step % 6 >= 3
        has_sparkle = outer_phase and bob >= 1 and step < 18
        top_y = bob - 1 if has_sparkle else bob
        bot_y = bob + HELP_PILL_H
        assert 0 <= top_y and bot_y <= HELP_H, f"Frame {step} escapes 16x15: y=[{top_y}, {bot_y})"

    for i, (hb, hit, bubble, d) in enumerate(zip(reg_helps, reg_hits, reg_bubbles, reg_draws)):
        assert rect_contains(hit, hb), f"Seat {i}: help {hb} outside own hit {hit}!"
        for j, other_hit in enumerate(reg_hits):
            if j != i:
                assert not rects_overlap(hb, other_hit), f"Seat {i}: help {hb} overlaps Seat {j} hit {other_hit}!"
        for j, zone in enumerate(reg_zones):
            assert not rects_overlap(hb, zone), f"Seat {i}: help {hb} overlaps Seat {j} plate zone {zone}!"
        assert not rects_overlap(hb, bubble), f"Seat {i}: help {hb} overlaps own status bubble {bubble}!"

        is_right = d["facing"] == "right"
        mon_spr = sprites["monitorLeftOn" if is_right else "monitorRightOn"]
        mon_rect: Rect = (d["monitorX"], d["monitorY"], int(mon_spr["w"]), int(mon_spr["h"]))
        assert not rects_overlap(hb, mon_rect), f"Seat {i}: help {hb} overlaps monitor {mon_rect}!"

        min_zone_gap = min(rect_gap(hb, z) for z in reg_zones)
        min_hit_margin = min(
            hb[0] - hit[0],
            hb[1] - hit[1],
            (hit[0] + hit[2]) - (hb[0] + hb[2]),
            (hit[1] + hit[3]) - (hb[1] + hb[3]),
        )
        rows.append(
            {
                "seat": f"Regular Seat {i} ({d['facing']})",
                "hit": hit,
                "help": hb,
                "bubble": bubble,
                "bubble_gap": rect_gap(hb, bubble),
                "min_plate_gap": min_zone_gap,
                "min_hit_margin": min_hit_margin,
            }
        )

    cmd_hit: Rect = (
        cmd_seat["hit"]["x"],
        cmd_seat["hit"]["y"],
        cmd_seat["hit"]["width"],
        cmd_seat["hit"]["height"],
    )
    cmd_zone: Rect = (cmd_seat["plate"]["x"] - PLATE_W // 2, cmd_seat["plate"]["y"], PLATE_W, PLATE_H)
    cmd_bubble: Rect = (cmd_draw["bubbleX"], cmd_draw["bubbleY"], BUBBLE_SIZE, BUBBLE_SIZE)
    board_rect: Rect = (cmd_board["x"], cmd_board["y"], cmd_board["width"], cmd_board["height"])
    assert rect_contains(cmd_hit, cmd_help), f"Commander: help {cmd_help} outside hit {cmd_hit}!"
    assert not rects_overlap(cmd_help, cmd_zone), f"Commander: help {cmd_help} overlaps plate zone {cmd_zone}!"
    assert not rects_overlap(cmd_help, cmd_bubble), f"Commander: help {cmd_help} overlaps bubble {cmd_bubble}!"
    assert not rects_overlap(cmd_help, board_rect), f"Commander: help {cmd_help} overlaps whiteboard {board_rect}!"

    cmd_min_hit_margin = min(
        cmd_help[0] - cmd_hit[0],
        cmd_help[1] - cmd_hit[1],
        (cmd_hit[0] + cmd_hit[2]) - (cmd_help[0] + cmd_help[2]),
        (cmd_hit[1] + cmd_hit[3]) - (cmd_help[1] + cmd_help[3]),
    )
    rows.append(
        {
            "seat": "Commander Seat (front)",
            "hit": cmd_hit,
            "help": cmd_help,
            "bubble": cmd_bubble,
            "bubble_gap": rect_gap(cmd_help, cmd_bubble),
            "min_plate_gap": rect_gap(cmd_help, cmd_zone),
            "min_hit_margin": cmd_min_hit_margin,
        }
    )

    print("GEOMETRY PASS across all 6 seats & 20 frames:")
    for r in rows:
        print(
            f"  {r['seat']:24s} help={str(r['help']):18s} "
            f"inside_hit_margin>={r['min_hit_margin']}px  "
            f"bubble_gap={r['bubble_gap']}px  min_plate_gap={r['min_plate_gap']}px"
        )
    return rows


def find_fixture(fixtures_dir: Path, name: str) -> Path | None:
    if not fixtures_dir.exists():
        return None
    matches = list(fixtures_dir.rglob(name))
    return matches[0] if matches else None


def nearest_scale(im: Image.Image, factor: int) -> Image.Image:
    from PIL import Image

    return im.resize((im.width * factor, im.height * factor), Image.Resampling.NEAREST)


def crop_exact_art_canvas(im: Image.Image) -> Image.Image:
    """Locate the exact 384x320 stacked Commander+Regular art canvas inside a fixture screenshot."""
    rgb = im.convert("RGB")
    px = rgb.load()
    w, h = rgb.size
    # Top ceiling slab beam of 2F Commander starts with outline #2E202B (46, 32, 43) across 384px
    # (or dark outerRim at corner x=0, so check x+2..x+30 for solid #2E202B outline row).
    for y in range(h - FLOOR_H * 2 + 1):
        for x in range(w - FLOOR_W + 1):
            if px[x + 2, y] == (46, 32, 43) and px[x + 20, y] == (46, 32, 43) and px[x + 200, y] == (46, 32, 43):
                # Confirm timber beam row right below (wf1 = #CE925C = (206, 146, 92))
                if px[x + 20, y + 1] == (206, 146, 92):
                    return im.crop((x, y, x + FLOOR_W, y + FLOOR_H * 2))
    raise RuntimeError(f"Could not locate 384x320 art canvas in fixture image ({w}x{h})")


def compose_compare_with_inset(compare_src: Path, clean_src: Path, dst: Path, theme: str) -> None:
    from PIL import Image, ImageDraw

    comp = Image.open(compare_src).convert("RGB")
    clean = crop_exact_art_canvas(Image.open(clean_src)).convert("RGB")
    comp_2x = nearest_scale(comp, 2)

    # Exact 4x zoomed insets from the 384x320 art canvas (top 160=Commander, bottom 160=Regular)
    crops = [
        ("4x Zoom: S0 'help' cue only", (62, 184, 122, 234)),
        ("4x Zoom: S1 yellow '?' only", (166, 184, 226, 234)),
        ("4x Zoom: S2 '?' + 'help' side-by-side", (264, 184, 326, 234)),
        ("4x Zoom: S4 '?' + 'help' (tightest)", (216, 243, 278, 293)),
        ("4x Zoom: Commander '?' + 'help'", (170, 20, 236, 70)),
    ]
    zoomed = [(label, nearest_scale(clean.crop(box), 4)) for label, box in crops]

    bg = (26, 24, 34) if theme == "dark" else (246, 243, 236)
    fg = (238, 236, 246) if theme == "dark" else (46, 32, 43)
    border = (90, 168, 232)
    pad = 24
    gap = 18
    inset_header = 34
    inset_row_h = 200 + 26
    total_inset_w = sum(im.width for _, im in zoomed) + gap * (len(zoomed) - 1)
    out_w = max(comp_2x.width + pad * 2, total_inset_w + pad * 2)
    out_h = pad + comp_2x.height + pad + inset_header + inset_row_h + pad

    canvas = Image.new("RGB", (out_w, out_h), bg)
    draw = ImageDraw.Draw(canvas)
    comp_x = (out_w - comp_2x.width) // 2
    canvas.paste(comp_2x, (comp_x, pad))

    strip_y = pad + comp_2x.height + pad
    draw.line([(pad, strip_y - 10), (out_w - pad, strip_y - 10)], fill=(120, 130, 150), width=1)
    draw.text(
        (pad, strip_y),
        f"4x Nearest-Neighbor Close-Up ({theme.upper()}): Sky-Blue/Teal 'help' Megaphone Pill vs Amber-Yellow '?' Bubble",
        fill=fg,
    )

    cur_x = (out_w - total_inset_w) // 2
    img_y = strip_y + inset_header
    for label, zim in zoomed:
        draw.text((cur_x, img_y - 16), label, fill=fg)
        canvas.paste(zim, (cur_x, img_y))
        draw.rectangle([cur_x - 1, img_y - 1, cur_x + zim.width, img_y + zim.height], outline=border, width=2)
        cur_x += zim.width + gap

    canvas.save(dst)
    print(f"  wrote {dst.name:34s} ({canvas.size[0]}x{canvas.size[1]})")


def draw_rect_2x(draw: ImageDraw.ImageDraw, rect: Rect, y_off: int, color: tuple[int, int, int, int]) -> None:
    x, y, w, h = rect
    x0, y0 = x * 2, (y + y_off) * 2
    x1, y1 = (x + w) * 2 - 1, (y + y_off + h) * 2 - 1
    draw.rectangle([x0, y0, x1, y1], fill=(color[0], color[1], color[2], 38), outline=(color[0], color[1], color[2], 255), width=2)


def build_geometry_proof(clean_src: Path, dst: Path) -> None:
    from PIL import Image, ImageDraw

    layouts = json.loads((ASSETS_DIR / "scene-layouts.json").read_text(encoding="utf-8"))
    anchors = layouts["anchors"]
    reg_seats = anchors["regularSeats"]
    reg_draws = layouts["regularSeatsDraw"]
    cmd_seat = anchors["commanderSeat"]
    cmd_draw = layouts["commanderDraw"]
    reg_helps, cmd_help = resolve_help_boxes(layouts)

    clean = crop_exact_art_canvas(Image.open(clean_src)).convert("RGBA")
    base = nearest_scale(clean, 2)
    overlay = Image.new("RGBA", base.size, (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)

    BLUE = (58, 130, 246, 255)
    GREEN = (34, 197, 94, 255)
    ORANGE = (249, 115, 22, 255)
    CYAN = (6, 182, 212, 255)

    # Top half (y_off = 0): 2F Commander
    cmd_hit: Rect = (cmd_seat["hit"]["x"], cmd_seat["hit"]["y"], cmd_seat["hit"]["width"], cmd_seat["hit"]["height"])
    cmd_zone: Rect = (cmd_seat["plate"]["x"] - PLATE_W // 2, cmd_seat["plate"]["y"], PLATE_W, PLATE_H)
    cmd_bubble: Rect = (cmd_draw["bubbleX"], cmd_draw["bubbleY"], BUBBLE_SIZE, BUBBLE_SIZE)
    draw_rect_2x(draw, cmd_hit, 0, BLUE)
    draw_rect_2x(draw, cmd_zone, 0, GREEN)
    draw_rect_2x(draw, cmd_bubble, 0, ORANGE)
    draw_rect_2x(draw, cmd_help, 0, CYAN)

    # Bottom half (y_off = 160): 1F Regular seats 0..4
    for s, d, hb in zip(reg_seats, reg_draws, reg_helps):
        hit: Rect = (s["hit"]["x"], s["hit"]["y"], s["hit"]["width"], s["hit"]["height"])
        zone: Rect = (s["plate"]["x"] - PLATE_W // 2, s["plate"]["y"], PLATE_W, PLATE_H)
        bubble: Rect = (d["bubbleX"], d["bubbleY"], BUBBLE_SIZE, BUBBLE_SIZE)
        draw_rect_2x(draw, hit, FLOOR_H, BLUE)
        draw_rect_2x(draw, zone, FLOOR_H, GREEN)
        draw_rect_2x(draw, bubble, FLOOR_H, ORANGE)
        draw_rect_2x(draw, hb, FLOOR_H, CYAN)

    composited = Image.alpha_composite(base, overlay).convert("RGB")
    header_h = 48
    out = Image.new("RGB", (composited.width, composited.height + header_h), (24, 24, 32))
    out.paste(composited, (0, header_h))
    hdraw = ImageDraw.Draw(out)
    hdraw.text(
        (12, 8),
        "Geometry Proof (2x, all 6 seats, 20-frame union): ZERO overlap with plate zones, other hits, or status bubbles",
        fill=(242, 242, 248),
    )
    legend = [
        ("BLUE: seat.hit", (96, 165, 250), 130),
        ("GREEN: 44x12 plate zone", (74, 222, 128), 192),
        ("ORANGE: 16x16 status bubble", (251, 146, 60), 210),
        ("CYAN: 16x15 'help' cue", (34, 211, 238), 180),
    ]
    lx = 12
    for text, col, advance in legend:
        hdraw.rectangle([lx, 28, lx + 10, 38], fill=col)
        hdraw.text((lx + 14, 26), text, fill=(225, 228, 238))
        lx += advance

    out.save(dst)
    print(f"  wrote {dst.name:34s} ({out.size[0]}x{out.size[1]})")


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Verify `help` SceneCue 20-frame geometry across all 6 seats and export report PNGs."
    )
    parser.add_argument(
        "--out-dir",
        type=Path,
        required=True,
        help="Output directory for exported `help` cue visual report PNGs.",
    )
    parser.add_argument(
        "--fixtures-dir",
        type=Path,
        default=None,
        help="Directory to search for rendered fixture PNGs (default: <repo>/.cache/fixtures).",
    )
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    out_dir: Path = args.out_dir
    fixtures_dir: Path = args.fixtures_dir if args.fixtures_dir is not None else DEFAULT_FIXTURES_DIR

    verify_all_frames()
    out_dir.mkdir(parents=True, exist_ok=True)

    needed = [
        "loft__scene__tower-scene--helpCueCompare.light.png",
        "loft__scene__tower-scene--helpCueCleanFloors.light.png",
        "loft__scene__tower-scene--helpCueCompare.dark.png",
        "loft__scene__tower-scene--helpCueCleanFloors.dark.png",
    ]
    resolved = {name: find_fixture(fixtures_dir, name) for name in needed}
    missing = [name for name, path in resolved.items() if path is None]
    if missing:
        if args.fixtures_dir is not None:
            raise FileNotFoundError(f"Missing fixture screenshots in {fixtures_dir}: {', '.join(missing)}")
        print(f"WARNING: skipping fixture image export; missing shots in {fixtures_dir}: {', '.join(missing)}")
        return

    for theme in ("light", "dark"):
        compare_src = resolved[f"loft__scene__tower-scene--helpCueCompare.{theme}.png"]
        clean_src = resolved[f"loft__scene__tower-scene--helpCueCleanFloors.{theme}.png"]
        assert compare_src is not None and clean_src is not None
        compose_compare_with_inset(
            compare_src,
            clean_src,
            out_dir / f"help-vs-question-{theme}-2x.png",
            theme,
        )
    clean_light = resolved["loft__scene__tower-scene--helpCueCleanFloors.light.png"]
    assert clean_light is not None
    build_geometry_proof(clean_light, out_dir / "help-geometry-proof.png")


if __name__ == "__main__":
    main()
