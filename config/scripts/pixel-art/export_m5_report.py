"""Export M5 collaboration storyboard PNGs (light & dark, integer 2x nearest-neighbor)."""

from __future__ import annotations

from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[3]
FIXTURES_DIR = ROOT / ".cache/fixtures"
REPORT_DIR = Path("/Users/yuzheng/agent-loft/reports/living-pixel-tower/art/m5")


def find_fixture(name: str) -> Path:
    matches = list(FIXTURES_DIR.rglob(name))
    if not matches:
        raise FileNotFoundError(f"Missing fixture screenshot: {name}")
    return matches[0]


def main() -> None:
    REPORT_DIR.mkdir(parents=True, exist_ok=True)
    for theme in ("light", "dark"):
        src = find_fixture(f"loft__scene__tower-scene--collabStory.{theme}.png")
        im = Image.open(src)
        big = im.resize((im.width * 2, im.height * 2), Image.Resampling.NEAREST)
        dst = REPORT_DIR / f"collab-storyboard-{theme}-2x.png"
        big.save(dst)
        print(f"  wrote {dst.name:34s} (1x={im.size[0]}x{im.size[1]} -> 2x={big.size[0]}x{big.size[1]})")


if __name__ == "__main__":
    main()
