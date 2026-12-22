"""Export M1.1 (256x112) review PNGs, same-width reference comparison, and exact proportion audit.

Reads fixture PNGs from .cache/fixtures/m1-1/ and writes clean deliverables into
/Users/yuzheng/agent-loft/reports/living-pixel-tower/art/m1-1/.
"""

from __future__ import annotations

import json
from pathlib import Path
from PIL import Image, ImageDraw

OUT_DIR = Path("/Users/yuzheng/agent-loft/reports/living-pixel-tower/art/m1-1")
REFERENCE_PNG = Path("/Users/yuzheng/agent-loft/reports/living-pixel-tower/reference.png")

FLOOR_W = 256
FLOOR_H = 112


def build_same_width_comparison(ref_path: Path, m1_3x_path: Path) -> Image.Image:
    """Side-by-side comparison at the EXACT SAME building display width (apples-to-apples scale!)."""
    ref = Image.open(ref_path).convert("RGBA")
    # Crop left building frame of reference.png (outer wooden walls edge-to-edge)
    ref_crop = ref.crop((24, 96, 1084, ref.height - 16))
    m1 = Image.open(m1_3x_path).convert("RGBA")
    # Crop out the 12px fixture padding around the 768px-wide 3x tower canvas
    m1_inner = m1.crop((12, 12, m1.width - 12, m1.height - 12))

    # Scale reference building crop to match m1_inner.width EXACTLY!
    target_w = m1_inner.width
    ref_h = int(round(ref_crop.height * (target_w / ref_crop.width)))
    ref_disp = ref_crop.resize((target_w, ref_h), Image.Resampling.LANCZOS)

    pad = 24
    out_w = target_w * 2 + pad * 3
    out_h = max(ref_disp.height, m1_inner.height) + pad * 2
    out = Image.new("RGBA", (out_w, out_h), (244, 240, 232, 255))

    ref_y = pad + (out_h - pad * 2 - ref_disp.height) // 2
    m1_y = pad + (out_h - pad * 2 - m1_inner.height) // 2
    out.paste(ref_disp, (pad, ref_y))
    out.paste(m1_inner, (pad * 2 + target_w, m1_y))

    draw = ImageDraw.Draw(out)
    draw.rectangle(
        [pad - 1, ref_y - 1, pad + target_w, ref_y + ref_disp.height],
        outline=(120, 100, 90, 255),
    )
    draw.rectangle(
        [pad * 2 + target_w - 1, m1_y - 1, pad * 2 + target_w * 2, m1_y + m1_inner.height],
        outline=(111, 87, 178, 255),
    )
    return out


def audit_proportions(repo_root: Path) -> None:
    assets = repo_root / "src/renderer/src/assets/pixel-tower"
    people = json.loads((assets / "people-parts.json").read_text())["sprites"]
    scene_sprites = json.loads((assets / "scene-sprites.json").read_text())["sprites"]
    layouts = json.loads((assets / "scene-layouts.json").read_text())

    def visible_box(spr: dict[str, object]) -> tuple[int, int, int, int]:
        rows: list[str] = spr["rows"]  # type: ignore[assignment]
        ys = [y for y, r in enumerate(rows) if any(ch != "." for ch in r)]
        xs = [x for r in rows for x, ch in enumerate(r) if ch != "."]
        return min(xs), min(ys), max(xs) - min(xs) + 1, max(ys) - min(ys) + 1

    _, _, desk_w, desk_h = visible_box(scene_sprites["desk1f"])
    _, _, exec_w, exec_h = visible_box(scene_sprites["execDesk"])
    # Measure seated character visible height and head width (rows y=7..18 of seated-right:L2:typing)
    l2 = people["seated-right:L2:typing"]
    _, _, _, l2_h = visible_box(l2)
    head_rows = l2["rows"][6:19]
    head_xs = [x for r in head_rows for x, ch in enumerate(r) if ch != "."]
    head_w = max(head_xs) - min(head_xs) + 1

    print("=== M1.1 PROPORTION AUDIT (256x112) ===")
    print(f"Regular desk width:   {desk_w}px / {FLOOR_W}px = {desk_w / FLOOR_W * 100:.2f}%  (target 18-20%)")
    print(f"Exec desk width:      {exec_w}px / {FLOOR_W}px = {exec_w / FLOOR_W * 100:.2f}%  (target ~40%)")
    print(f"Seated char height:   {l2_h}px / {FLOOR_H}px = {l2_h / FLOOR_H * 100:.2f}%  (target >=22%)")
    print(f"Head width (L2):      {head_w}px / {FLOOR_W}px = {head_w / FLOOR_W * 100:.2f}%  (target ~6.0-7.0%)")
    anchors = layouts["anchors"]
    for i, s in enumerate(anchors["regularSeats"]):
        px, py = s["plate"]["x"], s["plate"]["y"]
        print(f"Seat {i} plate:         ({px}, {py}) = ({px / FLOOR_W * 100:.1f}%, {py / FLOOR_H * 100:.1f}%)")
    cx, cy = anchors["commanderSeat"]["plate"]["x"], anchors["commanderSeat"]["plate"]["y"]
    print(f"Commander plate:      ({cx}, {cy}) = ({cx / FLOOR_W * 100:.1f}%, {cy / FLOOR_H * 100:.1f}%)")


def main() -> None:
    repo_root = Path(__file__).resolve().parents[3]
    src_dir = repo_root / ".cache/fixtures/m1-1"
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    copies = [
        ("loft__scene__tower-scene--reference1x.light.png", "tower-full-light.png"),
        ("loft__scene__tower-scene--reference.light.png", "tower-full-light-3x.png"),
        ("loft__scene__tower-scene--reference1x.dark.png", "tower-full-dark.png"),
        ("loft__scene__tower-scene--reference.dark.png", "tower-full-dark-3x.png"),
        ("loft__scene__tower-scene--referenceSelected.light.png", "tower-selected-light-3x.png"),
        ("loft__scene__tower-scene--commanderFloor.light.png", "commander-floor-light-3x.png"),
        ("loft__scene__tower-scene--regularFloor.light.png", "regular-floor-light-3x.png"),
    ]
    for src_name, dst_name in copies:
        img = Image.open(src_dir / src_name).convert("RGBA")
        img.save(OUT_DIR / dst_name)

    if REFERENCE_PNG.exists():
        build_same_width_comparison(REFERENCE_PNG, OUT_DIR / "tower-full-light-3x.png").save(
            OUT_DIR / "compare-reference-vs-m1-1.png"
        )
    audit_proportions(repo_root)
    print(f"Exported M1.1 review images to {OUT_DIR}")


if __name__ == "__main__":
    main()
