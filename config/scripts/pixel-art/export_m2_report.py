"""Export M2 visual verification sheets, pure-black silhouette test, and M1.1 invariant proof.

Outputs into the directory passed via --out-dir:
  - roster-legacy-20-light.png / roster-legacy-20-dark.png
  - roster-new-12-light.png / roster-new-12-dark.png
  - silhouette-check.png (all 32 characters as pure solid black silhouettes!)
  - outfits-matrix-light.png
  - poses-and-bubbles-light.png / poses-and-bubbles-dark.png
  - tower-statuses-light-2x.png / tower-statuses-dark-2x.png
"""

from __future__ import annotations

import argparse
import gzip
import json
import shutil
from pathlib import Path

from pixel_canvas import PixelCanvas

ROOT = Path(__file__).resolve().parents[3]
ASSETS_DIR = ROOT / "src/renderer/src/assets/pixel-tower"
DEFAULT_FIXTURES_DIR = ROOT / ".cache/fixtures"


def _decode_layer(
    sprite: dict[str, object],
    canvas: PixelCanvas,
    slot_map: dict[str, str],
    ox: int = 0,
    oy: int = 0,
    clip_min_y: int = 0,
) -> None:
    legend = sprite["legend"]
    rows = sprite["rows"]
    assert isinstance(legend, dict) and isinstance(rows, list)
    for y in range(max(0, clip_min_y), int(sprite["h"])):
        row = rows[y]
        for x, ch in enumerate(row):
            if ch != ".":
                tok = legend.get(ch, "")
                if tok:
                    canvas.px(x + ox, y + oy, slot_map.get(tok, tok))


def generate_silhouette_check(
    parts: dict[str, object], roster: dict[str, object], target: Path
) -> None:
    """Render all 32 characters' portraits as pure solid black silhouettes in an 8x4 grid."""
    from PIL import Image, ImageDraw

    all_ids: list[str] = roster["allIds"]  # type: ignore[assignment]
    roster_map: dict[str, dict[str, object]] = roster["roster"]  # type: ignore[assignment]
    portrait_bases: dict[str, dict[str, object]] = parts["portraitBases"]  # type: ignore[assignment]
    hair_portrait: dict[str, dict[str, object]] = parts["hair"]["portrait"]  # type: ignore[index]

    scale = 4
    cols, rows = 8, 4
    cell_w, cell_h = 32 * scale + 24, 32 * scale + 36
    pad = 24
    header_h = 44
    img_w = pad * 2 + cols * cell_w
    img_h = pad * 2 + header_h + rows * cell_h

    sheet = Image.new("RGB", (img_w, img_h), (248, 245, 238))
    draw = ImageDraw.Draw(sheet)
    draw.text(
        (pad, 16),
        f"Living Pixel Tower - 32-Character Pure Black Silhouette Check ({parts['artVersion']})",
        fill=(46, 32, 43),
    )

    for idx, cid in enumerate(all_ids):
        col = idx % cols
        row = idx // cols
        cx = pad + col * cell_w
        cy = pad + header_h + row * cell_h
        draw.rectangle([cx + 4, cy + 4, cx + cell_w - 4, cy + cell_h - 4], fill=(255, 253, 248), outline=(215, 206, 192))

        entry = roster_map[cid]
        c = PixelCanvas(32, 32)
        slot_map: dict[str, str] = entry["colors"]  # type: ignore[assignment]
        _decode_layer(portrait_bases[str(entry["torsoStyle"])], c, slot_map)
        _decode_layer(hair_portrait[str(entry["hairStyle"])], c, slot_map)
        c.auto_outline("O")

        sil = Image.new("RGBA", (32, 32), (0, 0, 0, 0))
        px = sil.load()
        assert px is not None
        for y in range(32):
            for x in range(32):
                if c.grid[y][x] != ".":
                    px[x, y] = (22, 18, 26, 255)
        sil_big = sil.resize((32 * scale, 32 * scale), Image.Resampling.NEAREST)
        sheet.paste(sil_big, (cx + 12, cy + 8), sil_big)

        tag = f"{cid} | {entry['hairStyle']}"
        draw.text((cx + 10, cy + 32 * scale + 14), tag[:22], fill=(46, 32, 43))

    target.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(target)
    print(f"Wrote {target} ({sheet.size[0]}x{sheet.size[1]})")


def _rect_intersects(a: tuple[int, int, int, int], b: tuple[int, int, int, int]) -> bool:
    ax, ay, aw, ah = a
    bx, by, bw, bh = b
    return ax < bx + bw and ax + aw > bx and ay < by + bh and ay + ah > by


def _rect_contains(outer: tuple[int, int, int, int], inner: tuple[int, int, int, int]) -> bool:
    ox, oy, ow, oh = outer
    ix, iy, iw, ih = inner
    return ix >= ox and iy >= oy and ix + iw <= ox + ow and iy + ih <= oy + oh


def verify_m1_1_invariants_across_m2(
    parts: dict[str, object], roster: dict[str, object], layouts: dict[str, object]
) -> None:
    """Assert EVERY 32 chars x 10 poses x all frames stays strictly inside M1.1 hit rects & clear of 44x12 plate zones!"""
    all_ids: list[str] = roster["allIds"]  # type: ignore[assignment]
    roster_map: dict[str, dict[str, object]] = roster["roster"]  # type: ignore[assignment]
    poses: dict[str, dict[str, object]] = parts["poses"]  # type: ignore[assignment]
    sr_torsos: dict[str, dict[str, object]] = parts["seatedRightTorsos"]  # type: ignore[assignment]
    sr_heads: dict[str, dict[str, object]] = parts["seatedRightHeads"]  # type: ignore[assignment]
    sf_torsos: dict[str, dict[str, object]] = parts["seatedFrontTorsos"]  # type: ignore[assignment]
    sf_heads: dict[str, dict[str, object]] = parts["seatedFrontHeads"]  # type: ignore[assignment]
    hair_sr: dict[str, dict[str, object]] = parts["hair"]["seatedRight"]  # type: ignore[index]
    hair_pt: dict[str, dict[str, object]] = parts["hair"]["portrait"]  # type: ignore[index]
    side_arms: dict[str, dict[str, object]] = parts["sideArms"]  # type: ignore[assignment]
    front_arms: dict[str, dict[str, object]] = parts["frontArms"]  # type: ignore[assignment]

    # Compute union bounding box across ALL 32 chars x 10 poses x all frames for seated-right (28x40) & seated-front (32x40)
    sr_min_x, sr_min_y, sr_max_x, sr_max_y = 28, 40, -1, -1
    sf_min_x, sf_min_y, sf_max_x, sf_max_y = 32, 40, -1, -1
    total_side = 0
    total_front = 0

    for cid in all_ids:
        entry = roster_map[cid]
        ts = str(entry["torsoStyle"])
        hs = str(entry["hairStyle"])
        colors: dict[str, str] = entry["colors"]  # type: ignore[assignment]
        for pspec in poses.values():
            for f in pspec["frames"]:  # type: ignore[index]
                # Seated right
                cs = PixelCanvas(28, 40)
                _decode_layer(sr_torsos[ts], cs, colors)
                _decode_layer(sr_heads[f["expr"]], cs, colors, f["sideDx"], f["sideDy"])
                _decode_layer(hair_sr[hs], cs, colors, f["sideDx"], f["sideDy"])
                _decode_layer(side_arms[f["sideArm"]], cs, colors)
                cs.auto_outline("O")
                for y in range(40):
                    for x in range(28):
                        if cs.grid[y][x] != ".":
                            sr_min_x = min(sr_min_x, x); sr_max_x = max(sr_max_x, x)
                            sr_min_y = min(sr_min_y, y); sr_max_y = max(sr_max_y, y)
                total_side += 1

                # Seated front
                cf = PixelCanvas(32, 40)
                _decode_layer(sf_torsos[ts], cf, colors)
                _decode_layer(sf_heads[f["expr"]], cf, colors, f["frontDx"], 2 + f["frontDy"])
                _decode_layer(hair_pt[hs], cf, colors, f["frontDx"], 2 + f["frontDy"])
                _decode_layer(front_arms[f["frontArm"]], cf, colors)
                cf.auto_outline("O")
                for y in range(40):
                    for x in range(32):
                        if cf.grid[y][x] != ".":
                            sf_min_x = min(sf_min_x, x); sf_max_x = max(sf_max_x, x)
                            sf_min_y = min(sf_min_y, y); sf_max_y = max(sf_max_y, y)
                total_front += 1

    print(
        f"M2 bounding envelopes: side ({total_side} combos) x={sr_min_x}..{sr_max_x}, y={sr_min_y}..{sr_max_y}; "
        f"front ({total_front} combos) x={sf_min_x}..{sf_max_x}, y={sf_min_y}..{sf_max_y}"
    )

    anchors = layouts["anchors"]
    reg_draw = layouts["regularSeatsDraw"]
    cmd_draw = layouts["commanderDraw"]
    pw, ph = 44, 12

    hits: list[tuple[int, int, int, int]] = []
    zones: list[tuple[int, int, int, int]] = []
    bubbles: list[tuple[int, int, int, int]] = []
    persons: list[tuple[int, int, int, int]] = []

    for i, seat in enumerate(anchors["regularSeats"]):  # type: ignore[index]
        d = reg_draw[i]  # type: ignore[index]
        h = (seat["hit"]["x"], seat["hit"]["y"], seat["hit"]["width"], seat["hit"]["height"])
        z = (seat["plate"]["x"] - pw // 2, seat["plate"]["y"], pw, ph)
        b = (d["bubbleX"], d["bubbleY"], 16, 16)
        if d["facing"] == "right":
            px0, px1 = d["personX"] + sr_min_x, d["personX"] + sr_max_x
        else:
            px0, px1 = d["personX"] + (27 - sr_max_x), d["personX"] + (27 - sr_min_x)
        py0, py1 = d["personY"] + sr_min_y, d["personY"] + sr_max_y
        p_rect = (px0, py0, px1 - px0 + 1, py1 - py0 + 1)

        assert _rect_contains(h, p_rect), f"Seat {i} hit {h} does not contain union person rect {p_rect}"
        assert _rect_contains(h, b), f"Seat {i} hit {h} does not contain bubble {b}"
        hits.append(h); zones.append(z); bubbles.append(b); persons.append(p_rect)

    for i in range(len(hits)):
        for j in range(len(hits)):
            if i != j:
                assert not _rect_intersects(hits[i], hits[j]), f"Seat hit overlap {i} vs {j}"
                assert not _rect_intersects(zones[i], persons[j]), f"Seat {i} plate zone overlaps Seat {j} person!"
                assert not _rect_intersects(bubbles[i], hits[j]), f"Seat {i} bubble overlaps Seat {j} hit!"
            assert not _rect_intersects(bubbles[i], zones[j]), f"Seat {i} bubble overlaps Seat {j} plate zone!"

    # Commander seat
    c_seat = anchors["commanderSeat"]  # type: ignore[index]
    ch = (c_seat["hit"]["x"], c_seat["hit"]["y"], c_seat["hit"]["width"], c_seat["hit"]["height"])
    cz = (c_seat["plate"]["x"] - pw // 2, c_seat["plate"]["y"], pw, ph)
    cb = (cmd_draw["bubbleX"], cmd_draw["bubbleY"], 16, 16)  # type: ignore[index]
    cp = (cmd_draw["personX"] + sf_min_x, cmd_draw["personY"] + sf_min_y, sf_max_x - sf_min_x + 1, sf_max_y - sf_min_y + 1)  # type: ignore[index]
    assert _rect_contains(ch, cp), f"Commander hit {ch} does not contain union front person {cp}"
    assert _rect_contains(ch, cb), f"Commander hit {ch} does not contain bubble {cb}"
    assert not _rect_intersects(cb, cz), f"Commander bubble {cb} overlaps plate zone {cz}"
    print("M1.1 + M2 GEOMETRIC INVARIANT CHECK PASS: 0 regressions across all 32 chars x 10 poses x all frames + 9 bubbles!")


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Verify 32x10 pose geometry invariants, render silhouette sheet, and export M2 report PNGs."
    )
    parser.add_argument(
        "--out-dir",
        type=Path,
        required=True,
        help="Output directory for generated silhouette sheet and copied fixture PNGs.",
    )
    parser.add_argument(
        "--fixtures-dir",
        type=Path,
        default=DEFAULT_FIXTURES_DIR,
        help="Directory to search for rendered fixture PNGs (default: <repo>/.cache/fixtures).",
    )
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    out_dir: Path = args.out_dir
    fixtures_dir: Path = args.fixtures_dir

    out_dir.mkdir(parents=True, exist_ok=True)
    parts = json.loads((ASSETS_DIR / "people-parts.json").read_text(encoding="utf-8"))
    roster = json.loads((ASSETS_DIR / "people-roster.json").read_text(encoding="utf-8"))
    layouts = json.loads((ASSETS_DIR / "scene-layouts.json").read_text(encoding="utf-8"))

    generate_silhouette_check(parts, roster, out_dir / "silhouette-check.png")
    verify_m1_1_invariants_across_m2(parts, roster, layouts)

    copy_map = {
        "lib__pixel-people__pixel-people-m2--rosterLegacy.light.png": "roster-legacy-20-light.png",
        "lib__pixel-people__pixel-people-m2--rosterLegacy.dark.png": "roster-legacy-20-dark.png",
        "lib__pixel-people__pixel-people-m2--rosterNew.light.png": "roster-new-12-light.png",
        "lib__pixel-people__pixel-people-m2--rosterNew.dark.png": "roster-new-12-dark.png",
        "lib__pixel-people__pixel-people-m2--outfitsMatrix.light.png": "outfits-matrix-light.png",
        "lib__pixel-people__pixel-people-m2--posesAndBubbles.light.png": "poses-and-bubbles-light.png",
        "lib__pixel-people__pixel-people-m2--posesAndBubbles.dark.png": "poses-and-bubbles-dark.png",
        "loft__scene__tower-scene--multiStatus.light.png": "tower-statuses-light-2x.png",
        "loft__scene__tower-scene--multiStatus.dark.png": "tower-statuses-dark-2x.png",
    }

    missing = []
    if fixtures_dir.exists():
        from PIL import Image

        for src_name, dst_name in copy_map.items():
            matches = list(fixtures_dir.rglob(src_name))
            if not matches:
                missing.append(src_name)
                continue
            shutil.copy2(matches[0], out_dir / dst_name)
            im = Image.open(out_dir / dst_name)
            print(f"  copied {dst_name:32s} ({im.size[0]}x{im.size[1]})")
    else:
        missing = list(copy_map.keys())

    if missing:
        print("WARNING: missing fixture shots:", ", ".join(missing))

    print("\nAsset JSON bundle sizes:")
    total_raw = 0
    total_gz = 0
    for p in sorted(ASSETS_DIR.glob("*.json")):
        raw = p.read_bytes()
        gz = gzip.compress(raw)
        total_raw += len(raw)
        total_gz += len(gz)
        print(f"  {p.name:24s}: {len(raw):7,d} B raw | {len(gz):6,d} B gzip")
    print(f"  {'TOTAL':24s}: {total_raw:7,d} B raw | {total_gz:6,d} B gzip")


if __name__ == "__main__":
    main()
