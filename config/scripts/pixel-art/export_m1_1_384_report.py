"""Verify hit-box containment, pairwise disjointness, and 44x12 TOWER_PLATE_ZONE invariants.

Programmatically asserts ALL FOUR geometry invariants across 1F (seats 0..4) and 2F (commander):
  1. Each seat's hit rect FULLY CONTAINS its own person (all roster characters x all poses/frames),
     chair (including empty rear chair), desk, monitor, AND 16x16 status bubble rect.
  2. ALL regular seats' hit rects (0..4) are pairwise DISJOINT (zero pixel overlap), and
     2F commander hit is disjoint from commanderBoard.
  3. NO seat's 16x16 status bubble overlaps ANY OTHER seat's hit rect OR ANY seat's 44x12 plate zone
     ([plate.x - 22, plate.y, 44, 12]), and no OTHER seat's person/chair overlaps ANY seat's 44x12 plate zone.
  4. Every seat's plate.y >= its desk front bottom edge.

When fixture screenshots are available, draws plate-zone-debug.png into --out-dir with:
  - BLUE   = hit rects
  - GREEN  = 44x12 TOWER_PLATE_ZONE rects
  - ORANGE = 16x16 status bubble rects
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import TYPE_CHECKING

from pixel_canvas import PixelCanvas

if TYPE_CHECKING:
    from PIL import Image

ROOT = Path(__file__).resolve().parents[3]
DEFAULT_FIXTURES_DIR = ROOT / ".cache/fixtures/m1-1-384"
PLATE_W = 44
PLATE_H = 12
BUBBLE_SIZE = 16

Rect = tuple[int, int, int, int]  # (x, y, w, h)


def nearest_scale(img: Image.Image, factor: int) -> Image.Image:
    from PIL import Image

    return img.resize((img.width * factor, img.height * factor), Image.Resampling.NEAREST)


def occupied_pixels(
    spr: dict[str, object], x0: int, y0: int, flip_x: bool = False
) -> set[tuple[int, int]]:
    w = int(spr["w"])  # type: ignore[arg-type]
    rows: list[str] = spr["rows"]  # type: ignore[assignment]
    out: set[tuple[int, int]] = set()
    for y, row in enumerate(rows):
        for x, ch in enumerate(row):
            if ch != ".":
                px = x0 + (w - 1 - x if flip_x else x)
                out.add((px, y0 + y))
    return out


def rects_overlap(a: Rect, b: Rect) -> bool:
    return not (a[0] + a[2] <= b[0] or b[0] + b[2] <= a[0] or a[1] + a[3] <= b[1] or b[1] + b[3] <= a[1])


def rect_contains_rect(outer: Rect, inner: Rect) -> bool:
    return (
        inner[0] >= outer[0]
        and inner[1] >= outer[1]
        and inner[0] + inner[2] <= outer[0] + outer[2]
        and inner[1] + inner[3] <= outer[1] + outer[3]
    )


def rect_contains_pt(r: Rect, pt: tuple[int, int]) -> bool:
    return r[0] <= pt[0] < r[0] + r[2] and r[1] <= pt[1] < r[1] + r[3]


def rect_distance(pt: tuple[int, int], r: Rect) -> int:
    dx = max(r[0] - pt[0], 0, pt[0] - (r[0] + r[2] - 1))
    dy = max(r[1] - pt[1], 0, pt[1] - (r[1] + r[3] - 1))
    return max(dx, dy)


def _stamp_layer(spr: dict[str, object], canvas: PixelCanvas, ox: int = 0, oy: int = 0) -> None:
    rows: list[str] = spr["rows"]  # type: ignore[assignment]
    for y, row in enumerate(rows):
        for x, ch in enumerate(row):
            if ch != ".":
                canvas.px(x + ox, y + oy, "X")


def union_person_pixels(
    parts: dict[str, object], roster: dict[str, object], *, side: bool
) -> set[tuple[int, int]]:
    """Compute union of occupied local pixels across all roster characters x all pose frames."""
    all_ids: list[str] = roster["allIds"]  # type: ignore[assignment]
    roster_map: dict[str, dict[str, object]] = roster["roster"]  # type: ignore[assignment]
    poses: dict[str, dict[str, object]] = parts["poses"]  # type: ignore[assignment]
    w, h = (28, 40) if side else (32, 40)
    union: set[tuple[int, int]] = set()
    for cid in all_ids:
        entry = roster_map[cid]
        ts = str(entry["torsoStyle"])
        hs = str(entry["hairStyle"])
        for pspec in poses.values():
            for f in pspec["frames"]:  # type: ignore[index]
                c = PixelCanvas(w, h)
                if side:
                    _stamp_layer(parts["seatedRightTorsos"][ts], c)  # type: ignore[index]
                    _stamp_layer(parts["seatedRightHeads"][f["expr"]], c, f["sideDx"], f["sideDy"])  # type: ignore[index]
                    _stamp_layer(parts["hair"]["seatedRight"][hs], c, f["sideDx"], f["sideDy"])  # type: ignore[index]
                    _stamp_layer(parts["sideArms"][f["sideArm"]], c)  # type: ignore[index]
                else:
                    _stamp_layer(parts["seatedFrontTorsos"][ts], c)  # type: ignore[index]
                    _stamp_layer(parts["seatedFrontHeads"][f["expr"]], c, f["frontDx"], 2 + f["frontDy"])  # type: ignore[index]
                    _stamp_layer(parts["hair"]["portrait"][hs], c, f["frontDx"], 2 + f["frontDy"])  # type: ignore[index]
                    _stamp_layer(parts["frontArms"][f["frontArm"]], c)  # type: ignore[index]
                c.auto_outline("O")
                for y in range(h):
                    for x in range(w):
                        if c.grid[y][x] != ".":
                            union.add((x, y))
    return union


def placed_union_pixels(
    local_pts: set[tuple[int, int]], w: int, x0: int, y0: int, flip_x: bool = False
) -> set[tuple[int, int]]:
    return {(x0 + (w - 1 - x if flip_x else x), y0 + y) for x, y in local_pts}


def verify_all_invariants(repo_root: Path) -> list[dict[str, object]]:
    assets = repo_root / "src/renderer/src/assets/pixel-tower"
    layouts = json.loads((assets / "scene-layouts.json").read_text())
    parts = json.loads((assets / "people-parts.json").read_text())
    roster = json.loads((assets / "people-roster.json").read_text())
    sprites = json.loads((assets / "scene-sprites.json").read_text())["sprites"]

    side_union = union_person_pixels(parts, roster, side=True)
    front_union = union_person_pixels(parts, roster, side=False)

    desk_spr = sprites["desk1f"]
    exec_spr = sprites["execDesk"]
    seats = layouts["anchors"]["regularSeats"]
    draws = layouts["regularSeatsDraw"]

    errors: list[str] = []
    results: list[dict[str, object]] = []

    hit_rects: list[Rect] = [
        (s["hit"]["x"], s["hit"]["y"], s["hit"]["width"], s["hit"]["height"]) for s in seats
    ]
    zone_rects: list[Rect] = [
        (s["plate"]["x"] - PLATE_W // 2, s["plate"]["y"], PLATE_W, PLATE_H) for s in seats
    ]
    bubble_rects: list[Rect] = [
        (d["bubbleX"], d["bubbleY"], BUBBLE_SIZE, BUBBLE_SIZE) for d in draws
    ]

    # Rule 2: Pairwise disjoint hit rects on 1F
    for i in range(len(hit_rects)):
        for j in range(i + 1, len(hit_rects)):
            if rects_overlap(hit_rects[i], hit_rects[j]):
                errors.append(f"Rule 2 FAIL: Seat {i} hit {hit_rects[i]} overlaps Seat {j} hit {hit_rects[j]}")

    # Rules 1, 3, 4 on 1F (seats 0..4)
    for i, (seat, d) in enumerate(zip(seats, draws)):
        hit = hit_rects[i]
        zone = zone_rects[i]
        bubble = bubble_rects[i]
        is_right = d["facing"] == "right"

        # Rule 4: plate.y >= desk front bottom edge
        desk_pts = occupied_pixels(desk_spr, d["deskX"], d["deskY"])
        desk_bottom = max(p[1] for p in desk_pts)
        if seat["plate"]["y"] < desk_bottom:
            errors.append(f"Rule 4 FAIL: Seat {i} plate.y={seat['plate']['y']} < desk_bottom={desk_bottom}")

        # Rule 1: hit rect fully contains own desk, monitor, chair(s), all persons/poses, and 16x16 bubble
        if not rect_contains_rect(hit, bubble):
            errors.append(f"Rule 1 FAIL: Seat {i} hit {hit} does not contain bubble {bubble}")
        mon_key = "monitorLeftOn" if is_right else "monitorRightOn"
        chair_key = "chairRight" if is_right else "chairLeft"
        own_pts = set(desk_pts)
        own_pts |= occupied_pixels(sprites[mon_key], d["monitorX"], d["monitorY"])
        own_pts |= occupied_pixels(sprites[chair_key], d["chairX"], d["chairY"])
        if "emptyChairX" in d:
            own_pts |= occupied_pixels(sprites["chairBack"], d["emptyChairX"], d["emptyChairY"])
        own_pts |= placed_union_pixels(side_union, 28, d["personX"], d["personY"], flip_x=not is_right)
        outside = [p for p in own_pts if not rect_contains_pt(hit, p)]
        if outside:
            xs = (min(p[0] for p in outside), max(p[0] for p in outside))
            ys = (min(p[1] for p in outside), max(p[1] for p in outside))
            errors.append(f"Rule 1 FAIL: Seat {i} has {len(outside)} own pixels outside hit {hit} (x={xs}, y={ys})")

        # Rule 3: bubble vs all OTHER hits and ALL plate zones; OTHER person/chair vs own plate zone
        for j in range(len(seats)):
            if j != i and rects_overlap(bubble, hit_rects[j]):
                errors.append(f"Rule 3 FAIL: Seat {i} bubble {bubble} overlaps Seat {j} hit {hit_rects[j]}")
            if rects_overlap(bubble, zone_rects[j]):
                errors.append(f"Rule 3 FAIL: Seat {i} bubble {bubble} overlaps Seat {j} plate zone {zone_rects[j]}")

        min_other_person = 999
        min_other_chair = 999
        min_any_bubble = 999
        for j, dj in enumerate(draws):
            b_j = bubble_rects[j]
            for bx in (b_j[0], b_j[0] + b_j[2] - 1):
                for by in (b_j[1], b_j[1] + b_j[3] - 1):
                    min_any_bubble = min(min_any_bubble, rect_distance((bx, by), zone))
            if j == i:
                continue
            jr = dj["facing"] == "right"
            for pt in occupied_pixels(sprites["chairRight" if jr else "chairLeft"], dj["chairX"], dj["chairY"]):
                min_other_chair = min(min_other_chair, rect_distance(pt, zone))
            for pt in placed_union_pixels(side_union, 28, dj["personX"], dj["personY"], flip_x=not jr):
                min_other_person = min(min_other_person, rect_distance(pt, zone))

        if min_other_person == 0:
            errors.append(f"Rule 3 FAIL: Seat {i} plate zone {zone} overlaps another seat's person")
        if min_other_chair == 0:
            errors.append(f"Rule 3 FAIL: Seat {i} plate zone {zone} overlaps another seat's chair")

        results.append(
            {
                "seat": f"1F Seat {i}",
                "hit": hit,
                "plate": (seat["plate"]["x"], seat["plate"]["y"]),
                "zone": zone,
                "bubble": bubble,
                "deskBottom": desk_bottom,
                "minOtherPersonPx": min_other_person,
                "minOtherChairPx": min_other_chair,
                "minBubblePx": min_any_bubble,
            }
        )

    # 2F Commander floor invariants
    cd = layouts["commanderDraw"]
    cs = layouts["anchors"]["commanderSeat"]
    c_hit: Rect = (cs["hit"]["x"], cs["hit"]["y"], cs["hit"]["width"], cs["hit"]["height"])
    c_zone: Rect = (cs["plate"]["x"] - PLATE_W // 2, cs["plate"]["y"], PLATE_W, PLATE_H)
    c_bubble: Rect = (cd["bubbleX"], cd["bubbleY"], BUBBLE_SIZE, BUBBLE_SIZE)
    c_desk_pts = occupied_pixels(exec_spr, cd["deskX"], cd["deskY"])
    c_desk_bot = max(p[1] for p in c_desk_pts)
    if cs["plate"]["y"] < c_desk_bot:
        errors.append(f"Rule 4 FAIL: Commander plate.y={cs['plate']['y']} < desk_bottom={c_desk_bot}")
    if not rect_contains_rect(c_hit, c_bubble):
        errors.append(f"Rule 1 FAIL: Commander hit {c_hit} does not contain bubble {c_bubble}")
    c_own_pts = set(c_desk_pts)
    c_own_pts |= occupied_pixels(sprites["execChair"], cd["chairX"], cd["chairY"])
    c_own_pts |= placed_union_pixels(front_union, 32, cd["personX"], cd["personY"])
    c_outside = [p for p in c_own_pts if not rect_contains_pt(c_hit, p)]
    if c_outside:
        errors.append(f"Rule 1 FAIL: Commander has {len(c_outside)} own pixels outside hit {c_hit}")
    if rects_overlap(c_bubble, c_zone):
        errors.append(f"Rule 3 FAIL: Commander bubble {c_bubble} overlaps plate zone {c_zone}")
    board = layouts["anchors"]["commanderBoard"]
    b_rect: Rect = (board["x"], board["y"], board["width"], board["height"])
    if rects_overlap(c_hit, b_rect):
        errors.append(f"Rule 2 FAIL: Commander hit {c_hit} overlaps commanderBoard {b_rect}")

    c_min_person = min(rect_distance(pt, c_zone) for pt in c_own_pts if pt[1] < cd["deskY"])
    c_min_bubble = min(
        rect_distance((bx, by), c_zone)
        for bx in (c_bubble[0], c_bubble[0] + BUBBLE_SIZE - 1)
        for by in (c_bubble[1], c_bubble[1] + BUBBLE_SIZE - 1)
    )
    results.append(
        {
            "seat": "2F Commander",
            "hit": c_hit,
            "plate": (cs["plate"]["x"], cs["plate"]["y"]),
            "zone": c_zone,
            "bubble": c_bubble,
            "deskBottom": c_desk_bot,
            "minOtherPersonPx": c_min_person,
            "minOtherChairPx": c_min_person,
            "minBubblePx": c_min_bubble,
        }
    )

    print("=== FULL GEOMETRY INVARIANT AUDIT (384x160) ===")
    for r in results:
        print(
            f"{r['seat']:14s} hit={r['hit']} plate={r['plate']} zone={r['zone']} "
            f"bubble={r['bubble']} deskBot={r['deskBottom']} "
            f"minPerson={r['minOtherPersonPx']}px minChair={r['minOtherChairPx']}px minBubble={r['minBubblePx']}px"
        )
    if errors:
        raise AssertionError("Geometry invariant violations:\n" + "\n".join(errors))
    print("ALL 3 INVARIANTS + PLATE ZONE CLEARANCE PASSED WITH ZERO VIOLATIONS!")
    return results


def build_plate_zone_debug(repo_root: Path, tower_2x_path: Path) -> Image.Image:
    """Overlay BLUE hit rects, GREEN 44x12 plate zones, and ORANGE 16x16 bubble rects."""
    from PIL import Image, ImageDraw

    layouts = json.loads(
        (repo_root / "src/renderer/src/assets/pixel-tower/scene-layouts.json").read_text()
    )
    base = Image.open(tower_2x_path).convert("RGBA")
    overlay = Image.new("RGBA", base.size, (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)

    # Detect exact canvas top-left origin inside the fixture frame (p-3 + ComponentFixtureFrame padding)
    bg = base.getpixel((0, 0))
    px = base.load()
    assert px is not None
    content_xs = [x for x in range(base.width) if any(px[x, y] != bg for y in range(base.height))]
    content_ys = [y for y in range(base.height) if any(px[x, y] != bg for x in range(base.width))]
    origin_x = min(content_xs)
    # Roof top-most drawn pixel (roofPlanter top outline) sits at art y=4 -> canvas y = min(content_ys) - 4*scale
    scale = 2
    origin_y = min(content_ys) - 4 * scale
    roof_h = 32
    floor_h = 160

    def draw_box(
        floor_y: int,
        r: Rect,
        fill: tuple[int, int, int, int],
        outline: tuple[int, int, int, int],
    ) -> None:
        x0 = origin_x + r[0] * scale
        y0 = origin_y + (floor_y + r[1]) * scale
        x1 = x0 + r[2] * scale - 1
        y1 = y0 + r[3] * scale - 1
        draw.rectangle([x0, y0, x1, y1], fill=fill, outline=outline, width=2)

    BLUE_F, BLUE_O = (59, 130, 246, 36), (37, 99, 235, 240)
    GREEN_F, GREEN_O = (34, 197, 94, 68), (22, 163, 74, 245)
    ORANGE_F, ORANGE_O = (249, 115, 22, 64), (234, 88, 12, 245)

    # 2F Commander
    cs = layouts["anchors"]["commanderSeat"]
    cd = layouts["commanderDraw"]
    draw_box(roof_h, (cs["hit"]["x"], cs["hit"]["y"], cs["hit"]["width"], cs["hit"]["height"]), BLUE_F, BLUE_O)
    draw_box(roof_h, (cd["bubbleX"], cd["bubbleY"], BUBBLE_SIZE, BUBBLE_SIZE), ORANGE_F, ORANGE_O)
    draw_box(roof_h, (cs["plate"]["x"] - PLATE_W // 2, cs["plate"]["y"], PLATE_W, PLATE_H), GREEN_F, GREEN_O)

    # 1F Regular seats 0..4
    for s, d in zip(layouts["anchors"]["regularSeats"], layouts["regularSeatsDraw"]):
        fy = roof_h + floor_h
        draw_box(fy, (s["hit"]["x"], s["hit"]["y"], s["hit"]["width"], s["hit"]["height"]), BLUE_F, BLUE_O)
        draw_box(fy, (d["bubbleX"], d["bubbleY"], BUBBLE_SIZE, BUBBLE_SIZE), ORANGE_F, ORANGE_O)
        draw_box(fy, (s["plate"]["x"] - PLATE_W // 2, s["plate"]["y"], PLATE_W, PLATE_H), GREEN_F, GREEN_O)

    return Image.alpha_composite(base, overlay)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Verify 384x160 hit/plate/bubble invariants and export debug overlay images."
    )
    parser.add_argument(
        "--out-dir",
        type=Path,
        required=True,
        help="Output directory for exported verification images.",
    )
    parser.add_argument(
        "--fixtures-dir",
        type=Path,
        default=None,
        help="Directory containing rendered fixture PNGs (default: <repo>/.cache/fixtures/m1-1-384).",
    )
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    out_dir: Path = args.out_dir
    fixtures_dir: Path = args.fixtures_dir if args.fixtures_dir is not None else DEFAULT_FIXTURES_DIR

    verify_all_invariants(ROOT)
    out_dir.mkdir(parents=True, exist_ok=True)

    required_shots = [
        "loft__scene__tower-scene--reference.light.png",
        "loft__scene__tower-scene--reference.dark.png",
        "loft__scene__tower-scene--referenceSelected.light.png",
        "loft__scene__tower-scene--referenceSelected.dark.png",
    ]
    missing = [name for name in required_shots if not (fixtures_dir / name).exists()]
    if missing:
        if args.fixtures_dir is not None:
            raise FileNotFoundError(f"Missing fixture screenshots in {fixtures_dir}: {', '.join(missing)}")
        print(f"WARNING: skipping fixture image export; missing shots in {fixtures_dir}: {', '.join(missing)}")
        return

    from PIL import Image

    ref_light = Image.open(fixtures_dir / required_shots[0]).convert("RGBA")
    ref_dark = Image.open(fixtures_dir / required_shots[1]).convert("RGBA")
    sel_light = Image.open(fixtures_dir / required_shots[2]).convert("RGBA")
    sel_dark = Image.open(fixtures_dir / required_shots[3]).convert("RGBA")

    ref_light.save(out_dir / "tower-full-light.png")
    nearest_scale(ref_light, 2).save(out_dir / "tower-full-light-2x.png")
    nearest_scale(ref_dark, 2).save(out_dir / "tower-full-dark-2x.png")
    nearest_scale(sel_light, 2).save(out_dir / "tower-selected-light-2x.png")
    nearest_scale(sel_dark, 2).save(out_dir / "tower-selected-dark-2x.png")

    build_plate_zone_debug(ROOT, out_dir / "tower-full-light.png").save(
        out_dir / "plate-zone-debug.png"
    )

    optional_copies = [
        ("loft__TowerIntegration--reference.light.png", "integration-reference.png"),
        ("loft__TowerIntegration--memberSelected.light.png", "integration-memberSelected.png"),
        ("loft__TowerIntegration--narrow.light.png", "integration-narrow.png"),
        ("lib__pixel-people__pixel-people--heroSheet.dark.png", "people-sheet-dark.png"),
    ]
    for src_name, dst_name in optional_copies:
        p = fixtures_dir / src_name
        if p.exists():
            Image.open(p).convert("RGBA").save(out_dir / dst_name)
    print(f"Exported M1.1-384 images to {out_dir}")


if __name__ == "__main__":
    main()
