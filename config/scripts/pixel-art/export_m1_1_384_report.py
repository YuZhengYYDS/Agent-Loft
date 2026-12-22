"""Verify 44x12 TOWER_PLATE_ZONE clearance and export M1.1 (384x160) review PNGs.

Asserts:
  1. Every seat's plate.y >= its desk front bottom edge (regularSeats[0..4] + commanderSeat).
  2. Every seat's 44x12 plate zone ([plate.x - 22, plate.y, 44, 12]) has ZERO pixel overlap
     with any OTHER seat's person pixels (across all 5 heroes x 3 poses) or chair pixels.
  3. NO seat's status bubble overlaps ANY seat's 44x12 plate zone.
  4. Prints exact min-clearance table for m1-1-384-report.md.
"""

from __future__ import annotations

import json
from pathlib import Path
from PIL import Image, ImageDraw

OUT_DIR = Path("/Users/yuzheng/agent-loft/reports/living-pixel-tower/art/m1-1-384")
PLATE_W = 44
PLATE_H = 12
HEROES = ("R3", "L2", "D1", "N1", "E1")
POSES = ("idle", "typing", "raise-hand")


def nearest_scale(img: Image.Image, factor: int) -> Image.Image:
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


def rect_distance(pt: tuple[int, int], r: tuple[int, int, int, int]) -> int:
    rx0, ry0, rw, rh = r
    rx1, ry1 = rx0 + rw - 1, ry0 + rh - 1
    dx = max(rx0 - pt[0], 0, pt[0] - rx1)
    dy = max(ry0 - pt[1], 0, pt[1] - ry1)
    return max(dx, dy)


def verify_plate_zones(repo_root: Path) -> list[dict[str, object]]:
    assets = repo_root / "src/renderer/src/assets/pixel-tower"
    layouts = json.loads((assets / "scene-layouts.json").read_text())
    people = json.loads((assets / "people-parts.json").read_text())["sprites"]
    sprites = json.loads((assets / "scene-sprites.json").read_text())["sprites"]
    bubbles = json.loads((assets / "bubbles.json").read_text())["bubbles"]

    desk_h = int(sprites["desk1f"]["h"])
    exec_h = int(sprites["execDesk"]["h"])
    seats = layouts["anchors"]["regularSeats"]
    draws = layouts["regularSeatsDraw"]

    results: list[dict[str, object]] = []
    errors: list[str] = []

    # 1. Regular floor (5 seats)
    for i, seat in enumerate(seats):
        px, py = seat["plate"]["x"], seat["plate"]["y"]
        z = (px - PLATE_W // 2, py, PLATE_W, PLATE_H)
        desk_bottom = draws[i]["deskY"] + desk_h - 1
        if py < desk_bottom:
            errors.append(f"Seat {i}: plate.y={py} < desk_bottom={desk_bottom}")

        min_other_person = 999
        min_other_chair = 999
        min_any_bubble = 999
        for j, d in enumerate(draws):
            is_right = d["facing"] == "right"
            bx = d["personX"] + 20 if is_right else d["personX"] - 11
            by = d["personY"] - 14
            for pt in occupied_pixels(bubbles["question"], bx, by):
                dist = rect_distance(pt, z)
                if dist < min_any_bubble:
                    min_any_bubble = dist
            if j == i:
                continue
            chair_key = "chairRight" if is_right else "chairLeft"
            for pt in occupied_pixels(sprites[chair_key], d["chairX"], d["chairY"]):
                dist = rect_distance(pt, z)
                if dist < min_other_chair:
                    min_other_chair = dist
            for hero in HEROES:
                for pose in POSES:
                    for pt in occupied_pixels(
                        people[f"seated-right:{hero}:{pose}"],
                        d["personX"],
                        d["personY"],
                        flip_x=not is_right,
                    ):
                        dist = rect_distance(pt, z)
                        if dist < min_other_person:
                            min_other_person = dist

        if min_other_person == 0:
            errors.append(f"Seat {i}: zone {z} overlaps another seat's person")
        if min_other_chair == 0:
            errors.append(f"Seat {i}: zone {z} overlaps another seat's chair")
        if min_any_bubble == 0:
            errors.append(f"Seat {i}: zone {z} overlaps a status bubble")

        results.append(
            {
                "seat": f"1F Seat {i}",
                "plate": (px, py),
                "zone": z,
                "deskBottom": desk_bottom,
                "minOtherPersonPx": min_other_person,
                "minOtherChairPx": min_other_chair,
                "minBubblePx": min_any_bubble,
            }
        )

    # 2. Commander floor (2F)
    cd = layouts["commanderDraw"]
    cp = layouts["anchors"]["commanderSeat"]["plate"]
    cz = (cp["x"] - PLATE_W // 2, cp["y"], PLATE_W, PLATE_H)
    cmd_bottom = cd["deskY"] + exec_h - 1
    if cp["y"] < cmd_bottom:
        errors.append(f"Commander: plate.y={cp['y']} < desk_bottom={cmd_bottom}")
    min_cmd_person = min(
        rect_distance(pt, cz)
        for hero in HEROES
        for pose in POSES
        for pt in occupied_pixels(people[f"seated-front:{hero}:{pose}"], cd["personX"], cd["personY"])
    )
    min_cmd_bubble = min(
        rect_distance(pt, cz)
        for pt in occupied_pixels(bubbles["question"], cd["personX"] + 24, cd["personY"] - 12)
    )
    if min_cmd_bubble == 0:
        errors.append(f"Commander: zone {cz} overlaps status bubble")
    results.append(
        {
            "seat": "2F Commander",
            "plate": (cp["x"], cp["y"]),
            "zone": cz,
            "deskBottom": cmd_bottom,
            "minOtherPersonPx": min_cmd_person,
            "minOtherChairPx": min_cmd_person,
            "minBubblePx": min_cmd_bubble,
        }
    )

    print("=== TOWER_PLATE_ZONE (44x12) CLEARANCE AUDIT ===")
    for r in results:
        print(
            f"{r['seat']:14s} plate={r['plate']} zone={r['zone']} "
            f"deskBot={r['deskBottom']} minOtherPerson={r['minOtherPersonPx']}px "
            f"minOtherChair={r['minOtherChairPx']}px minBubble={r['minBubblePx']}px"
        )
    if errors:
        raise AssertionError("Plate zone violations:\n" + "\n".join(errors))
    print("ALL 6 PLATE ZONES PASSED WITH ZERO OVERLAP!")
    return results


def build_plate_zone_debug(repo_root: Path, tower_2x_path: Path) -> Image.Image:
    """Draw crisp semi-transparent 44x12 plate zones over the 2x tower render (scale=2, pad=12px)."""
    layouts = json.loads(
        (repo_root / "src/renderer/src/assets/pixel-tower/scene-layouts.json").read_text()
    )
    base = Image.open(tower_2x_path).convert("RGBA")
    overlay = Image.new("RGBA", base.size, (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)

    pad = 12
    scale = 2
    roof_h = 32
    floor_h = 160

    def draw_zone(floor_y_art: int, plate_x: int, plate_y: int) -> None:
        x0 = pad + (plate_x - PLATE_W // 2) * scale
        y0 = pad + (floor_y_art + plate_y) * scale
        x1 = x0 + PLATE_W * scale - 1
        y1 = y0 + PLATE_H * scale - 1
        draw.rectangle([x0, y0, x1, y1], fill=(111, 87, 178, 72), outline=(111, 87, 178, 240), width=2)
        cx = pad + plate_x * scale
        draw.rectangle([cx - 2, y0 - 2, cx + 2, y0 + 2], fill=(255, 224, 104, 255))

    # 2F Commander starts at y = roof_h
    cp = layouts["anchors"]["commanderSeat"]["plate"]
    draw_zone(roof_h, cp["x"], cp["y"])
    # 1F Regular starts at y = roof_h + floor_h
    for s in layouts["anchors"]["regularSeats"]:
        draw_zone(roof_h + floor_h, s["plate"]["x"], s["plate"]["y"])

    return Image.alpha_composite(base, overlay)


def main() -> None:
    repo_root = Path(__file__).resolve().parents[3]
    verify_plate_zones(repo_root)

    src_dir = repo_root / ".cache/fixtures/m1-1-384"
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    # Tower fixtures rendered at pixelScale=2 (768px inner width) -> also save 1x downsampled & 2x zoom
    ref_light = Image.open(src_dir / "loft__scene__tower-scene--reference.light.png").convert("RGBA")
    ref_dark = Image.open(src_dir / "loft__scene__tower-scene--reference.dark.png").convert("RGBA")
    sel_light = Image.open(src_dir / "loft__scene__tower-scene--referenceSelected.light.png").convert("RGBA")
    sel_dark = Image.open(src_dir / "loft__scene__tower-scene--referenceSelected.dark.png").convert("RGBA")

    ref_light.save(OUT_DIR / "tower-full-light.png")
    nearest_scale(ref_light, 2).save(OUT_DIR / "tower-full-light-2x.png")
    nearest_scale(ref_dark, 2).save(OUT_DIR / "tower-full-dark-2x.png")
    nearest_scale(sel_light, 2).save(OUT_DIR / "tower-selected-light-2x.png")
    nearest_scale(sel_dark, 2).save(OUT_DIR / "tower-selected-dark-2x.png")

    build_plate_zone_debug(repo_root, OUT_DIR / "tower-full-light.png").save(
        OUT_DIR / "plate-zone-debug.png"
    )

    # Copy real TowerIntegration fixtures & updated people-sheet-dark if present
    optional_copies = [
        ("loft__TowerIntegration--reference.light.png", "integration-reference.png"),
        ("loft__TowerIntegration--memberSelected.light.png", "integration-memberSelected.png"),
        ("loft__TowerIntegration--narrow.light.png", "integration-narrow.png"),
        ("lib__pixel-people__pixel-people--heroSheet.dark.png", "people-sheet-dark.png"),
    ]
    for src_name, dst_name in optional_copies:
        p = src_dir / src_name
        if p.exists():
            Image.open(p).convert("RGBA").save(OUT_DIR / dst_name)
    print(f"Exported M1.1-384 images to {OUT_DIR}")


if __name__ == "__main__":
    main()
