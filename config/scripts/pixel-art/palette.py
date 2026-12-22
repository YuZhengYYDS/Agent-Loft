"""Master 16-bit warm pixel palette for Living Pixel Tower.

Single source of truth shared by character sprites, furniture sprites,
architectural backgrounds, and dark-theme exterior overrides.
"""

from __future__ import annotations

import json
from pathlib import Path

# Unified warm dark brown-plum outline (never pure #000000).
OUTLINE = "#2E202B"
WOOD_LINE = "#4A2C1D"

PALETTE: dict[str, str] = {
    ".": "",  # transparent
    # Outlines & neutral ink
    "O": OUTLINE,
    "o": "#46313E",
    "W": WOOD_LINE,
    "K": "#241B29",
    "w": "#FFFDF8",
    "g": "#E6E2D8",
    "G": "#C7C2BA",
    # Skin light (R3, L2, N1)
    "s1": "#FFE8CF",
    "s2": "#F8D1AC",
    "s3": "#DEA67F",
    "sb": "#EFA096",
    # Skin warm (D1, E1)
    "t1": "#FCDBB8",
    "t2": "#EAC096",
    "t3": "#CB9568",
    "tb": "#E49482",
    # Hair R3 (deep navy-black spiky)
    "hR1": "#586892",
    "hR2": "#39466B",
    "hR3": "#232B47",
    "hR4": "#171C30",
    # Hair L2 (lush purple wavy)
    "hL1": "#BE9CF0",
    "hL2": "#926ECA",
    "hL3": "#6A4B9E",
    "hL4": "#493074",
    # Hair D1 (chestnut brown fluffy)
    "hD1": "#B27B56",
    "hD2": "#8C593A",
    "hD3": "#663D26",
    "hD4": "#47291A",
    # Hair N1 (reddish-brown high bun)
    "hN1": "#C47059",
    "hN2": "#9E4F3E",
    "hN3": "#76372B",
    "hN4": "#52241D",
    # Hair E1 (dark espresso under cap)
    "hE1": "#73564A",
    "hE2": "#523A32",
    "hE3": "#382621",
    "hE4": "#251816",
    # Clothes R3 (deep purple blazer + gold star)
    "cR1": "#8C72CC",
    "cR2": "#6950A8",
    "cR3": "#4E3A85",
    "cR4": "#372763",
    "gold1": "#FFE97D",
    "gold2": "#EAB738",
    "gold3": "#B5831F",
    # Clothes L2 (soft lavender hoodie + white headphones)
    "cL1": "#D0B8F5",
    "cL2": "#A78BD9",
    "cL3": "#7E63B3",
    "cL4": "#5D458C",
    "hp1": "#FFFFFF",
    "hp2": "#E2DFF2",
    "hp3": "#A399C4",
    "hp4": "#5A4E7A",
    # Clothes D1 (dusty teal knit sweater)
    "cD1": "#70B2A9",
    "cD2": "#4D8E86",
    "cD3": "#366D68",
    "cD4": "#244F4D",
    # Clothes N1 (coral-pink top)
    "cN1": "#FA9F92",
    "cN2": "#E37A6D",
    "cN3": "#BC5B50",
    "cN4": "#8F4039",
    # Clothes E1 (green cap + amber-yellow jacket)
    "cap1": "#7CC26B",
    "cap2": "#549949",
    "cap3": "#397033",
    "cap4": "#264F24",
    "cE1": "#FCD465",
    "cE2": "#E8B13B",
    "cE3": "#C28A24",
    "cE4": "#916318",
    # Pants / shoes / inner tee
    "p1": "#5B5D73",
    "p2": "#434559",
    "p3": "#2F3042",
    "sh1": "#6D4F3E",
    "sh2": "#4B3328",
    # Glasses lens
    "gl1": "#E6F6FF",
    "gl2": "#B7DAEE",
    # Bubble yellow & semantic icons
    "by1": "#FFF29C",
    "by2": "#FCE068",
    "by3": "#E0B338",
    "br1": "#FF8C82",
    "br2": "#E0554F",
    "bg1": "#8CE084",
    "bg2": "#4CA854",
    "bb1": "#A6D6FA",
    "bb2": "#5B9AD6",
    # Architectural wood — cutaway frame
    "wf1": "#CE925C",
    "wf2": "#B07442",
    "wf3": "#8C5830",
    "wf4": "#693E21",
    # Architectural walls (cream plaster)
    "wl1": "#FCF4E3",
    "wl2": "#F4E8D0",
    "wl3": "#E8D7B9",
    "wl4": "#D7C29E",
    "wl5": "#C0A782",
    # 1F Honey Oak floor
    "f1a": "#EEC58A",
    "f1b": "#E0AD6F",
    "f1c": "#CF9658",
    "f1d": "#BA8046",
    "f1s": "#9C6635",
    # 2F Warm Walnut floor
    "f2a": "#E2B278",
    "f2b": "#D19B5F",
    "f2c": "#BE854B",
    "f2d": "#A66F3C",
    "f2s": "#87562C",
    # 1F Oak desks & bookcases
    "dk1": "#F0C58C",
    "dk2": "#DEA668",
    "dk3": "#C48B50",
    "dk4": "#9C6838",
    "dk5": "#784C28",
    # 2F Executive walnut furniture
    "wn1": "#AA6D44",
    "wn2": "#8C5432",
    "wn3": "#704024",
    "wn4": "#522D19",
    "wn5": "#3B1F12",
    # Charcoal hardware (chairs, monitors, keyboards)
    "ch1": "#7A8096",
    "ch2": "#595E73",
    "ch3": "#404457",
    "ch4": "#2D3040",
    "sc0": "#242D40",
    "sc1": "#313F59",
    "scT": "#78D1BE",
    "scA": "#F5CA73",
    "scP": "#B59CEB",
    "scG": "#8CD687",
    "scOff": "#262833",
    # Leather executive chair
    "lt1": "#A66A4A",
    "lt2": "#854F35",
    "lt3": "#633824",
    "lt4": "#452518",
    # Dusty teal upholstery & mustard pillow
    "sf1": "#79B0A8",
    "sf2": "#58918A",
    "sf3": "#3F706B",
    "sf4": "#2D5350",
    "mu1": "#FCE07C",
    "mu2": "#EBB844",
    "mu3": "#C48E24",
    # Rugs (warm cream woven)
    "rg1": "#FBF5E8",
    "rg2": "#ECE0C8",
    "rg3": "#D4C2A3",
    # Terracotta pots & soil
    "pt1": "#E38B56",
    "pt2": "#C46C3D",
    "pt3": "#9C4E27",
    "pt4": "#75381C",
    "soil": "#4D3222",
    # Foliage greens (4-tone)
    "lf1": "#9ED460",
    "lf2": "#70B347",
    "lf3": "#488735",
    "lf4": "#2D5E28",
    # Orange tabby cat
    "ct1": "#FBC06B",
    "ct2": "#E8963E",
    "ct3": "#BF6D24",
    "ct4": "#8C481B",
    "ctB": "#FDE7C2",
    # Brass lamp & elevator trim
    "brs1": "#FFE794",
    "brs2": "#E6B84E",
    "brs3": "#B5842A",
    "brs4": "#825B1D",
    "glow": "#FFF7CC",
    # Book / folder / sticky accents
    "bkR": "#D95D52",
    "bkO": "#E89448",
    "bkY": "#F0C850",
    "bkG": "#5DA862",
    "bkB": "#598EC9",
    "bkP": "#7C62B8",
    "bkT": "#56A39B",
    "bkC": "#F2EDE0",
    # Sky & city (day)
    "sky1": "#62AFE8",
    "sky2": "#88C9F4",
    "sky3": "#BBE3FC",
    "cld1": "#FFFFFF",
    "cld2": "#E3F2FC",
    "cld3": "#BAD6EB",
    "cty1": "#8CB5D6",
    "cty2": "#6994BE",
    "cty3": "#4E7AA5",
    "ctyW": "#B2D7F2",
    # Painting sunset
    "sn1": "#FCD58B",
    "sn2": "#F09B65",
    "sn3": "#C76B6B",
    "sn4": "#685A85",
    "sn5": "#484066",
    # Ground stone / roof terracotta
    "st1": "#DCD3C4",
    "st2": "#C2B6A3",
    "st3": "#A39581",
    "st4": "#7D705F",
    "rf1": "#C47552",
    "rf2": "#A3593B",
    "rf3": "#7D4029",
    "rf4": "#592C1D",
    # Subtle floor shadow (solid dark oak blend for sprite pixels)
    "shd": "#8C633B",
    "shd2": "#78512E",
}

DARK_EXTERIOR_OVERRIDES: dict[str, str] = {
    # Dusk/evening sky & lit warm city windows in dark theme
    "sky1": "#1B2344",
    "sky2": "#2E3A68",
    "sky3": "#5B4E7C",
    "cld1": "#6D6794",
    "cld2": "#4D4F7A",
    "cld3": "#373B63",
    "cty1": "#29335A",
    "cty2": "#1E2647",
    "cty3": "#151B35",
    "ctyW": "#FFD978",
    # Slightly deeper evening treetops outside windows only (applied in window painter)
    "outerBg": "#1A1724",
    "outerRim": "#2A2336",
}


def export_palette_json(target: Path) -> None:
    target.parent.mkdir(parents=True, exist_ok=True)
    payload = {
        "palette": PALETTE,
        "darkOverrides": DARK_EXTERIOR_OVERRIDES,
    }
    target.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    root = Path(__file__).resolve().parents[3]
    export_palette_json(root / "src/renderer/src/assets/pixel-tower/palette.json")
    print("Wrote palette.json")
