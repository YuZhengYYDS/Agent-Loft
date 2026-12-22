"""Export M3 visual verification sheets, 2x skyscraper variants, light-vs-dark compare, and 4-variant geometry check.

Outputs into /Users/yuzheng/agent-loft/reports/living-pixel-tower/art/m3/:
  - variants-light-2x.png & variants-dark-2x.png (integer 2x upscaled 5-story tower: 1F..4F + 5F commander!)
  - tower-dark-compare-2x.png (light vs cozy warm-dim dark evening lighting side-by-side!)
  - ambient-frames-sheet.png (tick 0 / 18 / 36 proving visible ambient motion deltas!)
  - construction-and-arrival-sheet.png (4 construction + 3 arrival zero-stretch storyboard!)
"""

from __future__ import annotations

import json
import shutil
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[3]
ASSETS_DIR = ROOT / "src/renderer/src/assets/pixel-tower"
FIXTURES_DIR = ROOT / ".cache/fixtures"
REPORT_DIR = Path("/Users/yuzheng/agent-loft/reports/living-pixel-tower/art/m3")


def _rect_intersects(a: tuple[int, int, int, int], b: tuple[int, int, int, int]) -> bool:
    ax, ay, aw, ah = a
    bx, by, bw, bh = b
    return ax < bx + bw and ax + aw > bx and ay < by + bh and ay + ah > by


def verify_4_variants_clearance() -> None:
    """Assert none of the 4 floor decor variants intrude into any seat's 44x12 plate zone or behind Seat 1."""
    layouts = json.loads((ASSETS_DIR / "scene-layouts.json").read_text(encoding="utf-8"))
    sprites = json.loads((ASSETS_DIR / "scene-sprites.json").read_text(encoding="utf-8"))["sprites"]
    anchors = layouts["anchors"]
    pw, ph = 44, 12
    zones = [
        (s["plate"]["x"] - pw // 2, s["plate"]["y"], pw, ph)
        for s in anchors["regularSeats"]
    ]
    seat1_head = (164, 44, 28, 22)

    # Decor placements across all 4 variants (matching tower-scene-backdrop.ts & tower-scene-ambient.ts)
    decor_placements = [
        ("sillPlant", 134, 41),
        ("paintingSkew", 12, 22), ("paintingWave", 12, 22),
        ("paintingBotanical", 12, 22), ("paintingAutumn", 12, 22),
        ("kanban1f", 202, 20), ("kanbanV2", 202, 20), ("kanbanV3", 202, 20), ("kanbanV4", 202, 20),
        ("bookcase1f", 276, 14), ("bookcaseV2", 276, 14), ("bookcaseV3", 276, 14), ("bookcaseV4", 276, 14),
        ("sofa1f", 16, 118), ("sofaTerracotta", 16, 118), ("sofaSage", 16, 118),
        ("plantSmall1f", 22, 82), ("plantCactusSmall", 22, 82),
        ("plantLarge1f", 336, 96), ("plantSnake1f", 336, 96),
        ("catRug1f", 289, 124), ("blueprintBasket1f", 290, 124), ("floorLamp1f", 298, 102),
    ]
    for name, x, y in decor_placements:
        spr = sprites[name]
        box = (x, y, int(spr["w"]), int(spr["h"]))
        assert not _rect_intersects(box, seat1_head), f"Decor {name} {box} intrudes behind Seat 1 head {seat1_head}!"
        for idx, z in enumerate(zones):
            # Bookcase top sits behind back-right seat 2 desk (y=14..82), never touching seat 2 plate y=87..99
            assert not _rect_intersects(box, z), f"Decor {name} {box} overlaps Seat {idx} 44x12 plate zone {z}!"

    print(f"4-Variant Decor Clearance PASS: all {len(decor_placements)} placements clear of Seat 1 head & all 44x12 plate zones!")


def find_fixture(name: str) -> Path:
    matches = list(FIXTURES_DIR.rglob(name))
    if not matches:
        raise FileNotFoundError(f"Missing fixture screenshot: {name}")
    return matches[0]


def make_side_by_side(light_path: Path, dark_path: Path, target: Path) -> None:
    im_l = Image.open(light_path).convert("RGB")
    im_d = Image.open(dark_path).convert("RGB")
    pad = 24
    header = 42
    gap = 24
    w = pad * 2 + im_l.width + gap + im_d.width
    h = pad * 2 + header + max(im_l.height, im_d.height)
    out = Image.new("RGB", (w, h), (32, 28, 38))
    draw = ImageDraw.Draw(out)
    draw.text((pad, 14), "Living Pixel Tower M3 - Light Daytime vs Cozy Evening Dark Mode (2x)", fill=(245, 240, 232))
    draw.text((pad, pad + 16), "LIGHT (Daytime Sunbeams)", fill=(252, 224, 152))
    draw.text((pad + im_l.width + gap, pad + 16), "DARK (Cozy Evening Glaze + Warm Lamp & Monitor Pools)", fill=(196, 178, 242))
    out.paste(im_l, (pad, pad + header))
    out.paste(im_d, (pad + im_l.width + gap, pad + header))
    out.save(target)
    print(f"  wrote {target.name:36s} ({out.size[0]}x{out.size[1]})")


def main() -> None:
    REPORT_DIR.mkdir(parents=True, exist_ok=True)
    verify_4_variants_clearance()

    # 1. Upscale 1x 5-story variants fixture cleanly 2x nearest-neighbor
    for theme in ("light", "dark"):
        src = find_fixture(f"loft__scene__tower-scene--variants.{theme}.png")
        im = Image.open(src)
        big = im.resize((im.width * 2, im.height * 2), Image.Resampling.NEAREST)
        dst = REPORT_DIR / f"variants-{theme}-2x.png"
        big.save(dst)
        print(f"  wrote {dst.name:36s} ({big.size[0]}x{big.size[1]})")

    # 2. Light vs cozy evening dark side-by-side comparison (2x reference tower)
    ref_l = find_fixture("loft__scene__tower-scene--reference.light.png")
    ref_d = find_fixture("loft__scene__tower-scene--reference.dark.png")
    make_side_by_side(ref_l, ref_d, REPORT_DIR / "tower-dark-compare-2x.png")

    # 3. Copy ambient frames & construction/arrival storyboards
    for src_name, dst_name in [
        ("loft__scene__tower-scene--ambientFrames.light.png", "ambient-frames-sheet.png"),
        ("loft__scene__tower-scene--constructionSteps.light.png", "construction-and-arrival-sheet.png"),
    ]:
        src = find_fixture(src_name)
        dst = REPORT_DIR / dst_name
        shutil.copy2(src, dst)
        im = Image.open(dst)
        print(f"  copied {dst.name:35s} ({im.size[0]}x{im.size[1]})")


if __name__ == "__main__":
    main()
