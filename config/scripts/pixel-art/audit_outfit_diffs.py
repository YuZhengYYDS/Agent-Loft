"""Deterministic real-compositor audit of all 32 characters x 9 outfits x 5 views.

Mirrors src/renderer/src/lib/pixel-people/pixel-people.ts and pixel-sprite-decode.ts
pixel-for-pixel (RGBA palette resolution, crownClipY, layer order, and 4-connected
pixel outline) directly from the bundled JSON assets.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

from pixel_canvas import hex_to_rgba

ROOT = Path(__file__).resolve().parents[3]
ASSETS_DIR = ROOT / "src/renderer/src/assets/pixel-tower"
VIEWS: tuple[str, ...] = ("icon", "portrait", "bust", "seated-right", "seated-front")


def _draw_indexed_rgba(
    buf: list[tuple[int, int, int, int]],
    w: int,
    h: int,
    sprite: dict[str, object],
    palette: dict[str, str],
    slot_map: dict[str, str],
    offset_x: int = 0,
    offset_y: int = 0,
    clip_min_y: int = 0,
) -> None:
    legend: dict[str, str] = sprite["legend"]  # type: ignore[assignment]
    rows: list[str] = sprite["rows"]  # type: ignore[assignment]
    sw = int(sprite["w"])
    sh = int(sprite["h"])
    start_y = max(0, clip_min_y)
    for y in range(start_y, sh):
        dy = y + offset_y
        if dy < 0 or dy >= h:
            continue
        row = rows[y]
        row_off = dy * w
        for x in range(sw):
            ch = row[x]
            if ch == ".":
                continue
            raw_tok = legend.get(ch, "")
            if not raw_tok:
                continue
            resolved_tok = slot_map.get(raw_tok, raw_tok)
            hex_color = palette.get(resolved_tok, "")
            if not hex_color:
                continue
            dx = x + offset_x
            if 0 <= dx < w:
                buf[row_off + dx] = hex_to_rgba(hex_color)


def _apply_pixel_outline(
    buf: list[tuple[int, int, int, int]], w: int, h: int, outline_hex: str
) -> None:
    opaque = [1 if px[3] > 0 else 0 for px in buf]
    outline_rgba = hex_to_rgba(outline_hex)
    for y in range(h):
        row_off = y * w
        for x in range(w):
            idx = row_off + x
            if opaque[idx]:
                continue
            if (
                (x > 0 and opaque[idx - 1])
                or (x + 1 < w and opaque[idx + 1])
                or (y > 0 and opaque[idx - w])
                or (y + 1 < h and opaque[idx + w])
            ):
                buf[idx] = outline_rgba


def compose_view(
    parts: dict[str, object],
    outfits: dict[str, dict[str, object]],
    palette: dict[str, str],
    entry: dict[str, object],
    outfit_id: str | None,
    view: str,
    pose_name: str = "idle",
    frame_index: int = 0,
) -> tuple[int, int, list[tuple[int, int, int, int]]]:
    outline_hex = palette.get("O", "#2E202B")
    colors: dict[str, str] = entry["colors"]  # type: ignore[assignment]
    ts = str(entry["torsoStyle"])
    hs = str(entry["hairStyle"])
    outfit = outfits.get(outfit_id) if outfit_id else None

    if view in ("icon", "portrait", "bust"):
        size = int(parts["sizes"][view])  # type: ignore[index]
        w, h = size, size
        buf: list[tuple[int, int, int, int]] = [(0, 0, 0, 0)] * (w * h)
        base_key = {"icon": "iconBases", "portrait": "portraitBases", "bust": "bustBases"}[view]
        base = parts[base_key][ts]  # type: ignore[index]
        hair = parts["hair"][view][hs]  # type: ignore[index]

        _draw_indexed_rgba(buf, w, h, base, palette, colors)
        if outfit:
            _draw_indexed_rgba(buf, w, h, outfit[f"{view}Torso"], palette, colors)  # type: ignore[arg-type]
        clip_y = int(outfit["crownClipY"][view]) if outfit else 0  # type: ignore[index]
        _draw_indexed_rgba(buf, w, h, hair, palette, colors, 0, 0, clip_y)
        if outfit:
            _draw_indexed_rgba(buf, w, h, outfit[f"{view}Head"], palette, colors)  # type: ignore[arg-type]
        _apply_pixel_outline(buf, w, h, outline_hex)
        return w, h, buf

    idle_frame = parts["poses"][pose_name]["frames"][frame_index]  # type: ignore[index]
    is_front = view == "seated-front"
    dims = parts["sizes"]["seatedFront" if is_front else "seatedSide"]  # type: ignore[index]
    w, h = int(dims["width"]), int(dims["height"])
    buf = [(0, 0, 0, 0)] * (w * h)

    torso = (
        parts["seatedFrontTorsos"][ts]  # type: ignore[index]
        if is_front
        else parts["seatedRightTorsos"][ts]  # type: ignore[index]
    )
    _draw_indexed_rgba(buf, w, h, torso, palette, colors)
    if outfit:
        ot = outfit["seatedFrontTorso"] if is_front else outfit["seatedRightTorso"]
        _draw_indexed_rgba(buf, w, h, ot, palette, colors)  # type: ignore[arg-type]

    head_dx = int(idle_frame["frontDx"] if is_front else idle_frame["sideDx"])
    head_dy = int(2 + idle_frame["frontDy"] if is_front else idle_frame["sideDy"])
    expr = str(idle_frame["expr"])
    head = (
        parts["seatedFrontHeads"][expr]  # type: ignore[index]
        if is_front
        else parts["seatedRightHeads"][expr]  # type: ignore[index]
    )
    _draw_indexed_rgba(buf, w, h, head, palette, colors, head_dx, head_dy)

    hair = (
        parts["hair"]["portrait"][hs]  # type: ignore[index]
        if is_front
        else parts["hair"]["seatedRight"][hs]  # type: ignore[index]
    )
    clip_y = (
        int(outfit["crownClipY"]["portrait" if is_front else "seatedRight"])  # type: ignore[index]
        if outfit
        else 0
    )
    _draw_indexed_rgba(buf, w, h, hair, palette, colors, head_dx, head_dy, clip_y)
    if outfit:
        oh = outfit["portraitHead"] if is_front else outfit["seatedRightHead"]
        _draw_indexed_rgba(buf, w, h, oh, palette, colors, head_dx, head_dy)  # type: ignore[arg-type]

    arm = (
        parts["frontArms"][idle_frame["frontArm"]]  # type: ignore[index]
        if is_front
        else parts["sideArms"][idle_frame["sideArm"]]  # type: ignore[index]
    )
    _draw_indexed_rgba(buf, w, h, arm, palette, colors)
    _apply_pixel_outline(buf, w, h, outline_hex)
    return w, h, buf


def buf_to_image(w: int, h: int, buf: list[tuple[int, int, int, int]]) -> object:
    from PIL import Image

    img = Image.new("RGBA", (w, h))
    img.putdata(buf)
    return img


def run_audit(
    assets_dir: Path,
    snapshot_dir: Path | None = None,
    low_diff_max: int = 5,
    fail_on_zero: bool = False,
    check_all_poses: bool = False,
) -> dict[str, object]:
    palette = json.loads((assets_dir / "palette.json").read_text(encoding="utf-8"))["palette"]
    parts = json.loads((assets_dir / "people-parts.json").read_text(encoding="utf-8"))
    roster = json.loads((assets_dir / "people-roster.json").read_text(encoding="utf-8"))
    outfits_data = json.loads((assets_dir / "people-outfits.json").read_text(encoding="utf-8"))
    outfits: dict[str, dict[str, object]] = outfits_data["outfits"]

    all_ids: list[str] = roster["allIds"]
    roster_map: dict[str, dict[str, object]] = roster["roster"]
    outfit_ids = list(outfits.keys())

    zeros: list[dict[str, object]] = []
    low_icons: list[dict[str, object]] = []
    min_diff_by_view: dict[str, tuple[int, str, str]] = {}

    if snapshot_dir is not None:
        snapshot_dir.mkdir(parents=True, exist_ok=True)

    for view in VIEWS:
        best: tuple[int, str, str] | None = None
        for cid in all_ids:
            entry = roster_map[cid]
            w, h, base_buf = compose_view(parts, outfits, palette, entry, None, view)
            if snapshot_dir is not None and view in ("icon", "portrait", "bust"):
                buf_to_image(w, h, base_buf).save(snapshot_dir / f"{cid}__plain__{view}.png")
            for oid in outfit_ids:
                _, _, out_buf = compose_view(parts, outfits, palette, entry, oid, view)
                diff = sum(1 for a, b in zip(base_buf, out_buf) if a != b)
                if best is None or diff < best[0]:
                    best = (diff, cid, oid)
                if diff == 0:
                    zeros.append(
                        {
                            "mascotId": cid,
                            "hairStyle": entry["hairStyle"],
                            "torsoStyle": entry["torsoStyle"],
                            "outfit": oid,
                            "view": view,
                            "diffPixels": diff,
                        }
                    )
                if view == "icon" and 0 < diff <= low_diff_max:
                    low_icons.append(
                        {
                            "mascotId": cid,
                            "hairStyle": entry["hairStyle"],
                            "torsoStyle": entry["torsoStyle"],
                            "outfit": oid,
                            "diffPixels": diff,
                        }
                    )
                if snapshot_dir is not None and view in ("icon", "portrait", "bust"):
                    buf_to_image(w, h, out_buf).save(snapshot_dir / f"{cid}__{oid}__{view}.png")
        assert best is not None
        min_diff_by_view[view] = best

    print(
        f"Audit artVersion={parts['artVersion']} | {len(all_ids)} chars x {len(outfit_ids)} outfits = "
        f"{len(all_ids) * len(outfit_ids)} pairs per view ({len(VIEWS)} views)"
    )
    print("\nMin diffPixels per view:")
    for view in VIEWS:
        d, cid, oid = min_diff_by_view[view]
        v_zeros = [z for z in zeros if z["view"] == view]
        print(f"  {view:14s}: zeros={len(v_zeros):3d} | min={d:3d}px ({cid} + {oid})")

    print(f"\nALL diffPixels == 0 pairs ({len(zeros)} total):")
    if not zeros:
        print("  (none)")
    else:
        for z in zeros:
            print(
                f"  - {z['view']:12s} | {z['mascotId']:3s} ({z['hairStyle']}, {z['torsoStyle']}) + {z['outfit']}"
            )

    low_icons.sort(key=lambda item: (int(item["diffPixels"]), str(item["outfit"]), str(item["mascotId"])))
    print(f"\nLow-diff icon pairs (1..{low_diff_max}px): {len(low_icons)} total")
    for item in low_icons:
        print(
            f"  - icon {int(item['diffPixels']):2d}px | {item['mascotId']:3s} "
            f"({item['hairStyle']}, {item['torsoStyle']}) + {item['outfit']}"
        )

    if check_all_poses:
        seated_pose_zeros: list[dict[str, object]] = []
        poses_map: dict[str, dict[str, object]] = parts["poses"]  # type: ignore[assignment]
        for view in ("seated-right", "seated-front"):
            for cid in all_ids:
                entry = roster_map[cid]
                for pname, pspec in poses_map.items():
                    frames_list: list[object] = pspec["frames"]  # type: ignore[assignment]
                    for fi in range(len(frames_list)):
                        _, _, base_buf = compose_view(parts, outfits, palette, entry, None, view, pname, fi)
                        for oid in outfit_ids:
                            _, _, out_buf = compose_view(parts, outfits, palette, entry, oid, view, pname, fi)
                            if base_buf == out_buf:
                                seated_pose_zeros.append(
                                    {"view": view, "mascotId": cid, "outfit": oid, "pose": pname, "frame": fi}
                                )
        print(f"\nAll seated poses/frames zero-diff count: {len(seated_pose_zeros)}")
        if fail_on_zero and seated_pose_zeros:
            raise SystemExit(f"FAIL: found {len(seated_pose_zeros)} zero-diff seated pose/frame combos!")

    if fail_on_zero and zeros:
        raise SystemExit(f"FAIL: found {len(zeros)} byte-identical (diffPixels == 0) pairs!")

    return {
        "artVersion": parts["artVersion"],
        "zeros": zeros,
        "lowIcons": low_icons,
        "minDiffByView": {k: {"diffPixels": v[0], "mascotId": v[1], "outfit": v[2]} for k, v in min_diff_by_view.items()},
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Audit 32x9 outfit diffs across all views.")
    parser.add_argument("--snapshot", type=Path, default=None, help="Optional dir to save rendered PNGs.")
    parser.add_argument("--low-diff-max", type=int, default=5, help="Max icon diff px to list for review.")
    parser.add_argument("--fail-on-zero", action="store_true", help="Exit non-zero if any pair has 0 diff.")
    parser.add_argument("--check-all-poses", action="store_true", help="Also scan all 10 seated poses x all frames.")
    parser.add_argument("--json-out", type=Path, default=None, help="Optional path to write JSON results.")
    args = parser.parse_args()

    result = run_audit(
        ASSETS_DIR,
        snapshot_dir=args.snapshot,
        low_diff_max=args.low_diff_max,
        fail_on_zero=args.fail_on_zero,
        check_all_poses=args.check_all_poses,
    )
    if args.json_out is not None:
        args.json_out.parent.mkdir(parents=True, exist_ok=True)
        args.json_out.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
