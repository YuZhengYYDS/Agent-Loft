"""Authoring script for Living Pixel Tower original 16-bit pixel people (Round 2 refined).

Generates:
  - src/renderer/src/assets/pixel-tower/people-parts.json
  - src/renderer/src/assets/pixel-tower/people-roster.json
  - src/renderer/src/assets/pixel-tower/bubbles.json

Refinements in Round 2:
  - Unobstructed raise-hand pose extending forward-up clear of face/cap brim
  - Rounder, organic 16-bit sculpted hair silhouettes (less boxy crowns)
  - Clean 2-3px breathing room at top of 32x32 portraits and 48x48 busts
  - Richer shading on glasses, headphones, high bun, and baseball cap
"""

from __future__ import annotations

import json
from pathlib import Path

from palette import export_palette_json
from pixel_canvas import PixelCanvas

ALL_MASCOT_IDS = [
    "A1", "B1", "D1", "E1", "F1", "G1", "H1", "H2", "I1", "J1",
    "K2", "L2", "M1", "N1", "O1", "P3", "Q1", "R3", "S2", "T1",
]

HERO_IDS = ("R3", "L2", "D1", "N1", "E1")

M1_TEMP_MAPPING: dict[str, str] = {
    "A1": "R3",
    "B1": "D1",
    "F1": "L2",
    "G1": "N1",
    "H1": "E1",
    "H2": "D1",
    "I1": "L2",
    "J1": "N1",
    "K2": "E1",
    "M1": "R3",
    "O1": "D1",
    "P3": "L2",
    "Q1": "N1",
    "S2": "E1",
    "T1": "R3",
}

CHAR_COLORS: dict[str, dict[str, str]] = {
    "R3": {
        "S1": "s1", "S2": "s2", "S3": "s3", "SB": "sb",
        "H1": "hR1", "H2": "hR2", "H3": "hR3", "H4": "hR4",
        "C1": "cR1", "C2": "cR2", "C3": "cR3", "C4": "cR4",
        "A1": "gold1", "A2": "gold2", "A3": "w", "A4": "g",
        "P1": "p1", "P2": "p2", "P3": "p3",
    },
    "L2": {
        "S1": "s1", "S2": "s2", "S3": "s3", "SB": "sb",
        "H1": "hL1", "H2": "hL2", "H3": "hL3", "H4": "hL4",
        "C1": "cL1", "C2": "cL2", "C3": "cL3", "C4": "cL4",
        "A1": "hp1", "A2": "hp2", "A3": "hp3", "A4": "hp4",
        "P1": "p1", "P2": "p2", "P3": "p3",
    },
    "D1": {
        "S1": "t1", "S2": "t2", "S3": "t3", "SB": "tb",
        "H1": "hD1", "H2": "hD2", "H3": "hD3", "H4": "hD4",
        "C1": "cD1", "C2": "cD2", "C3": "cD3", "C4": "cD4",
        "A1": "cD1", "A2": "cD2", "A3": "cD3", "A4": "cD4",
        "P1": "p1", "P2": "p2", "P3": "p3",
    },
    "N1": {
        "S1": "s1", "S2": "s2", "S3": "s3", "SB": "sb",
        "H1": "hN1", "H2": "hN2", "H3": "hN3", "H4": "hN4",
        "C1": "cN1", "C2": "cN2", "C3": "cN3", "C4": "cN4",
        "A1": "gold1", "A2": "gold2", "A3": "w", "A4": "g",
        "P1": "p1", "P2": "p2", "P3": "p3",
    },
    "E1": {
        "S1": "t1", "S2": "t2", "S3": "t3", "SB": "tb",
        "H1": "hE1", "H2": "hE2", "H3": "hE3", "H4": "hE4",
        "C1": "cE1", "C2": "cE2", "C3": "cE3", "C4": "cE4",
        "A1": "cap1", "A2": "cap2", "A3": "cap3", "A4": "cap4",
        "P1": "p1", "P2": "p2", "P3": "p3",
    },
}


# ---------------------------------------------------------------------------
# 1. ICON VIEW (16x16) — Crisp head-only sprite with breathing room
# ---------------------------------------------------------------------------

def _build_icon_head_base() -> PixelCanvas:
    c = PixelCanvas(16, 16)
    c.rect(3, 8, 1, 3, "S3")
    c.rect(12, 8, 1, 3, "S3")
    c.rect(4, 6, 8, 7, "S2")
    c.hline(5, 10, 13, "S3")
    c.rect(5, 7, 5, 2, "S1")
    c.vline(11, 7, 12, "S3")
    c.px(4, 11, "SB")
    c.px(11, 11, "SB")
    c.rect(5, 9, 2, 2, "K")
    c.px(5, 9, "w")
    c.rect(9, 9, 2, 2, "K")
    c.px(9, 9, "w")
    c.hline(7, 8, 12, "o")
    c.rect(5, 14, 6, 2, "C2")
    c.rect(6, 14, 4, 1, "C1")
    return c


def build_icon_sprite(hero_id: str) -> PixelCanvas:
    c = _build_icon_head_base()
    if hero_id == "R3":
        # Spiky curly dark-navy hair + 1px sunlit forehead gap + crisp glasses
        c.ellipse(8.0, 4.2, 5.2, 2.5, "H2")
        c.px(4, 1, "H2")
        c.px(7, 0, "H1")
        c.px(8, 0, "H2")
        c.px(11, 1, "H2")
        c.rect(2, 4, 2, 5, "H3")
        c.rect(12, 4, 2, 5, "H3")
        c.hline(5, 9, 2, "H1")
        # Clear 1px forehead highlight above glasses rim so glasses pop at 16x16!
        c.hline(5, 10, 7, "S1")
        # Glasses
        c.box(4, 8, 4, 4, "K", "gl1")
        c.box(8, 8, 4, 4, "K", "gl1")
        c.px(6, 10, "K")
        c.px(9, 10, "K")
        c.px(5, 9, "w")
        c.px(9, 9, "w")
        c.hline(7, 8, 14, "A3")
        c.px(10, 15, "A1")
    elif hero_id == "L2":
        # Rounded wavy purple hair + white over-ear headphones
        c.ellipse(8.0, 5.2, 5.0, 2.6, "H2")
        c.rect(3, 5, 2, 8, "H2")
        c.rect(11, 5, 2, 8, "H2")
        c.px(2, 10, "H3")
        c.px(13, 10, "H3")
        c.hline(5, 10, 4, "H1")
        c.px(5, 7, "H3")
        c.px(10, 7, "H3")
        # Headphones
        c.hline(5, 10, 2, "A1")
        c.px(3, 3, "A1")
        c.px(12, 3, "A1")
        c.vline(2, 4, 7, "A2")
        c.vline(13, 4, 7, "A2")
        c.rect(1, 7, 2, 4, "A1")
        c.rect(13, 7, 2, 4, "A1")
        c.px(1, 10, "A3")
        c.px(14, 10, "A3")
    elif hero_id == "D1":
        # Fluffy scalloped chestnut brown hair
        c.ellipse(8.0, 5.0, 5.2, 2.8, "H2")
        c.px(5, 2, "H1")
        c.px(9, 2, "H2")
        c.px(12, 3, "H3")
        c.rect(2, 5, 2, 4, "H3")
        c.rect(12, 5, 2, 4, "H3")
        c.px(5, 7, "H2")
        c.px(7, 8, "H3")
        c.px(10, 7, "H3")
        c.hline(5, 9, 3, "H1")
    elif hero_id == "N1":
        # Iconic high rounded top bun + gold hairband
        c.ellipse(8.0, 2.4, 3.0, 1.9, "H2")
        c.hline(6, 8, 1, "H1")
        c.hline(5, 10, 4, "A1")
        c.ellipse(8.0, 5.8, 5.0, 2.2, "H2")
        c.rect(3, 6, 2, 5, "H3")
        c.rect(11, 6, 2, 5, "H3")
        c.px(5, 7, "H2")
        c.px(10, 7, "H3")
        c.hline(5, 9, 5, "H1")
    elif hero_id == "E1":
        # Dark hair + green baseball cap with bold forward brim
        c.rect(3, 7, 2, 4, "H2")
        c.rect(11, 7, 2, 4, "H2")
        c.ellipse(8.0, 4.8, 5.2, 2.6, "A2")
        c.hline(5, 9, 3, "A1")
        c.px(7, 2, "A3")
        c.hline(3, 14, 6, "A2")
        c.hline(4, 15, 7, "A3")
        c.hline(10, 14, 6, "A1")
    c.auto_outline("O")
    return c


# ---------------------------------------------------------------------------
# 2. PORTRAIT VIEW (32x32) — Head + shoulders ID card photo (padded cleanly!)
# ---------------------------------------------------------------------------

def _build_portrait_base(hero_id: str, y_off: int = 1) -> PixelCanvas:
    c = PixelCanvas(32, 32)
    # Neck
    c.rect(13, 20 + y_off, 6, 5, "S3")
    c.rect(14, 21 + y_off, 4, 3, "S2")

    # Rounded cozy shoulders & torso
    c.rect(6, 24 + y_off, 20, 8 - y_off, "C2")
    c.hline(8, 23, 23 + y_off, "C2")
    c.rect(7, 25 + y_off, 4, 7 - y_off, "C1")
    c.rect(21, 25 + y_off, 5, 7 - y_off, "C3")
    c.vline(25, 25 + y_off, 31, "C4")

    if hero_id == "R3":
        c.rect(12, 23 + y_off, 8, 9 - y_off, "A3")
        c.vline(15, 25 + y_off, 31, "A4")
        c.rect(11, 23 + y_off, 3, 3, "A3")
        c.rect(18, 23 + y_off, 3, 3, "A3")
        c.px(12, 26 + y_off, "A4")
        c.px(19, 26 + y_off, "A4")
        c.line(10, 23 + y_off, 14, 31, "C3")
        c.line(11, 23 + y_off, 15, 31, "C1")
        c.line(21, 23 + y_off, 17, 31, "C3")
        c.line(20, 23 + y_off, 16, 31, "C2")
        # Bright gold star lapel badge
        c.px(20, 26 + y_off, "A1")
        c.hline(19, 21, 27 + y_off, "A1")
        c.px(19, 28 + y_off, "A2")
        c.px(21, 28 + y_off, "A2")
        c.px(20, 28 + y_off, "A1")
    elif hero_id == "L2":
        c.rect(10, 23 + y_off, 12, 3, "C1")
        c.hline(11, 20, 25 + y_off, "C3")
        c.vline(13, 26 + y_off, 30, "A1")
        c.vline(18, 26 + y_off, 30, "A1")
        c.px(13, 30, "A3")
        c.px(18, 30, "A3")
    elif hero_id == "D1":
        c.rect(11, 23 + y_off, 10, 2, "C3")
        c.hline(12, 19, 23 + y_off, "C1")
        for x in range(8, 24, 3):
            c.vline(x, 26 + y_off, 31, "C3")
    elif hero_id == "N1":
        c.rect(11, 23 + y_off, 10, 3, "A3")
        c.rect(13, 24 + y_off, 6, 2, "S2")
        c.hline(12, 19, 26 + y_off, "C3")
        c.px(16, 28 + y_off, "A3")
        c.px(16, 30, "A3")
    elif hero_id == "E1":
        c.rect(12, 23 + y_off, 8, 9 - y_off, "P2")
        c.rect(13, 23 + y_off, 6, 2, "P1")
        c.vline(11, 24 + y_off, 31, "C3")
        c.vline(20, 24 + y_off, 31, "C3")
        c.rect(10, 23 + y_off, 2, 3, "C1")
        c.rect(20, 23 + y_off, 2, 3, "C1")

    # Ears
    c.rect(8, 14 + y_off, 2, 4, "S3")
    c.px(8, 15 + y_off, "S2")
    c.rect(22, 14 + y_off, 2, 4, "S3")
    c.px(23, 15 + y_off, "S2")

    # Rounded friendly face
    c.ellipse(16.0, 15.2 + y_off, 6.8, 6.4, "S2")
    c.rect(10, 10 + y_off, 12, 10, "S2")
    c.hline(11, 20, 21 + y_off, "S3")
    c.rect(10, 11 + y_off, 6, 4, "S1")
    c.rect(10, 15 + y_off, 3, 4, "S1")
    c.vline(21, 12 + y_off, 19 + y_off, "S3")
    c.rect(10, 17 + y_off, 2, 1, "SB")
    c.rect(20, 17 + y_off, 2, 1, "SB")

    # Expressive eyes + gentle smile
    c.rect(11, 14 + y_off, 2, 3, "K")
    c.px(11, 14 + y_off, "w")
    c.rect(19, 14 + y_off, 2, 3, "K")
    c.px(19, 14 + y_off, "w")
    c.hline(14, 17, 19 + y_off, "o")
    return c


def _portrait_hair_R3(c: PixelCanvas, y: int = 1) -> None:
    # Sculpted fluffy spiky dark-navy hair (organic silhouette, >=2px top margin)
    c.ellipse(16.0, 8.2 + y, 8.4, 4.0, "H2")
    c.ellipse(11.0, 7.0 + y, 3.6, 2.5, "H2")
    c.ellipse(21.0, 7.2 + y, 3.6, 2.5, "H2")
    # Distinct playful curls/spikes on crown (min fill y=3, outline y=2 -> 2px top margin!)
    c.rect(9, 3 + y, 3, 3, "H2")
    c.rect(14, 2 + y, 4, 3, "H1")
    c.rect(19, 3 + y, 4, 3, "H2")
    c.px(12, 2 + y, "H2")
    c.px(22, 3 + y, "H3")
    # Fluffy side locks hugging temples
    c.rect(6, 8 + y, 3, 6, "H3")
    c.rect(23, 8 + y, 3, 6, "H3")
    c.px(5, 10 + y, "H3")
    c.px(26, 10 + y, "H3")
    # Soft jagged bangs
    c.rect(9, 9 + y, 4, 3, "H3")
    c.rect(13, 9 + y, 4, 2, "H2")
    c.px(15, 11 + y, "H3")
    c.rect(18, 9 + y, 5, 3, "H3")
    # Specular curls
    c.rect(11, 5 + y, 5, 2, "H1")
    c.rect(17, 5 + y, 4, 2, "H1")
    c.hline(9, 13, 7 + y, "H1")
    c.hline(10, 21, 9 + y, "H3")
    # Crisp rectangular dark-rimmed glasses (prominent!)
    c.box(9, 13 + y, 6, 5, "K", "gl1")
    c.box(17, 13 + y, 6, 5, "K", "gl1")
    c.hline(15, 16, 14 + y, "K")
    c.px(8, 14 + y, "K")
    c.px(23, 14 + y, "K")
    c.rect(12, 15 + y, 2, 2, "K")
    c.px(11, 14 + y, "w")
    c.rect(19, 15 + y, 2, 2, "K")
    c.px(18, 14 + y, "w")
    c.hline(10, 13, 16 + y, "gl2")
    c.hline(18, 21, 16 + y, "gl2")


def _portrait_hair_L2(c: PixelCanvas, y: int = 1) -> None:
    # Organic curved wavy purple hair billowing softly around cheeks/neck
    c.ellipse(16.0, 8.4 + y, 8.0, 3.8, "H2")
    c.ellipse(8.0, 15.5 + y, 2.8, 6.2, "H3")
    c.ellipse(24.0, 15.5 + y, 2.8, 6.2, "H3")
    c.ellipse(7.2, 18.0 + y, 2.4, 3.6, "H2")
    c.ellipse(24.8, 18.0 + y, 2.4, 3.6, "H2")
    c.rect(8, 20 + y, 3, 4, "H4")
    c.rect(21, 20 + y, 3, 4, "H4")
    # Soft parted wavy bangs
    c.rect(9, 9 + y, 4, 4, "H2")
    c.rect(19, 9 + y, 4, 4, "H2")
    c.rect(12, 9 + y, 3, 3, "H3")
    c.rect(17, 9 + y, 3, 3, "H3")
    c.px(15, 10 + y, "H2")
    # Glossy purple wave highlights
    c.ellipse(13.5, 6.6 + y, 3.5, 1.3, "H1")
    c.ellipse(19.5, 7.0 + y, 2.5, 1.1, "H1")
    c.vline(7, 14 + y, 19 + y, "H1")
    c.vline(24, 14 + y, 19 + y, "H1")
    # Curved white/lavender over-ear headphones (top fill y=4, outline y=3 -> 3px top margin!)
    c.hline(12, 19, 3 + y, "A1")
    c.hline(10, 21, 4 + y, "A1")
    c.hline(9, 22, 5 + y, "A2")
    c.rect(7, 6 + y, 2, 4, "A1")
    c.rect(23, 6 + y, 2, 4, "A1")
    c.vline(6, 9 + y, 12 + y, "A2")
    c.vline(25, 9 + y, 12 + y, "A2")
    # Sculpted rounded earcups
    c.rounded_rect(4, 11 + y, 5, 8, "A1", "A4")
    c.vline(6, 13 + y, 16 + y, "A2")
    c.px(5, 17 + y, "A3")
    c.rounded_rect(23, 11 + y, 5, 8, "A1", "A4")
    c.vline(25, 13 + y, 16 + y, "A2")
    c.px(26, 17 + y, "A3")


def _portrait_hair_D1(c: PixelCanvas, y: int = 1) -> None:
    # Fluffy scalloped messy chestnut-brown hair (organic curls, NOT flat top!)
    c.ellipse(16.0, 7.6 + y, 8.2, 4.2, "H2")
    c.ellipse(11.5, 5.2 + y, 3.6, 2.4, "H2")
    c.ellipse(16.5, 4.4 + y, 3.8, 2.4, "H1")
    c.ellipse(21.0, 5.8 + y, 3.5, 2.5, "H2")
    c.px(8, 5 + y, "H2")
    c.px(24, 6 + y, "H3")
    c.rect(7, 8 + y, 3, 7, "H3")
    c.rect(22, 8 + y, 3, 7, "H3")
    # Soft layered messy bangs
    c.rect(9, 9 + y, 4, 3, "H2")
    c.rect(13, 9 + y, 3, 4, "H3")
    c.rect(17, 9 + y, 5, 3, "H2")
    c.px(19, 12 + y, "H3")
    # Warm chestnut curl sheen
    c.hline(10, 14, 5 + y, "H1")
    c.hline(16, 20, 5 + y, "H1")
    c.hline(9, 12, 7 + y, "H1")
    c.hline(10, 21, 9 + y, "H3")


def _portrait_hair_N1(c: PixelCanvas, y: int = 1) -> None:
    # Lush high rounded bun + gold scrunchie (min fill y=3, outline y=2 -> >=2px top margin!)
    c.ellipse(16.0, 5.4 + y, 4.9, 3.0, "H2")
    c.ellipse(14.8, 4.5 + y, 2.8, 1.6, "H1")
    c.hline(12, 20, 7 + y, "H3")
    c.rect(11, 7 + y, 10, 2, "A1")
    c.hline(12, 19, 8 + y, "A2")
    # Softly curved crown & parted framing bangs
    c.ellipse(16.0, 10.4 + y, 7.8, 3.0, "H2")
    c.rect(7, 10 + y, 3, 9, "H3")
    c.rect(22, 10 + y, 3, 9, "H3")
    c.rect(9, 10 + y, 5, 3, "H2")
    c.rect(18, 10 + y, 5, 3, "H2")
    c.px(11, 13 + y, "H3")
    c.px(20, 13 + y, "H3")
    c.hline(10, 15, 9 + y, "H1")
    c.hline(17, 20, 9 + y, "H1")
    c.vline(8, 17 + y, 20 + y, "H3")
    c.vline(23, 17 + y, 20 + y, "H3")


def _portrait_hair_E1(c: PixelCanvas, y: int = 1) -> None:
    # Dark espresso short hair peeking neatly around ears
    c.rect(7, 11 + y, 3, 7, "H2")
    c.rect(22, 11 + y, 3, 7, "H2")
    c.vline(7, 13 + y, 17 + y, "H3")
    c.vline(24, 13 + y, 17 + y, "H3")
    c.rect(9, 11 + y, 14, 2, "H3")
    # Rounded green baseball cap dome
    c.ellipse(15.6, 8.2 + y, 8.0, 4.4, "A2")
    c.ellipse(13.8, 6.6 + y, 4.3, 1.9, "A1")
    c.rect(15, 3 + y, 2, 1, "A3")
    c.vline(16, 4 + y, 9 + y, "A3")
    # Crisp swept green visor brim with generous >=4px right canvas breathing room!
    c.rect(8, 10 + y, 17, 2, "A2")
    c.rect(10, 11 + y, 16, 2, "A3")
    c.hline(15, 24, 10 + y, "A1")
    c.hline(9, 23, 12 + y, "A4")


def build_portrait_sprite(hero_id: str) -> PixelCanvas:
    c = _build_portrait_base(hero_id, y_off=1)
    painters = {
        "R3": _portrait_hair_R3,
        "L2": _portrait_hair_L2,
        "D1": _portrait_hair_D1,
        "N1": _portrait_hair_N1,
        "E1": _portrait_hair_E1,
    }
    painters[hero_id](c, 1)
    c.auto_outline("O")
    return c


# ---------------------------------------------------------------------------
# 3. BUST VIEW (48x48) — Half-body badge portrait with balanced top margin
# ---------------------------------------------------------------------------

def build_bust_sprite(hero_id: str) -> PixelCanvas:
    c = PixelCanvas(48, 48)
    y = 2  # Clean top padding so crowns & buns never touch top edge!

    # Torso & broad shoulders
    c.rect(10, 32 + y, 28, 16 - y, "C2")
    c.hline(12, 35, 31 + y, "C2")
    c.hline(14, 33, 30 + y, "C2")
    c.rect(11, 33 + y, 6, 15 - y, "C1")
    c.rect(32, 33 + y, 6, 15 - y, "C3")
    c.vline(37, 34 + y, 47, "C4")
    c.vline(15, 36 + y, 47, "C3")
    c.vline(32, 36 + y, 47, "C4")

    if hero_id == "R3":
        c.rect(19, 30 + y, 10, 18 - y, "A3")
        c.vline(23, 33 + y, 47, "A4")
        c.rect(17, 30 + y, 4, 4, "A3")
        c.rect(27, 30 + y, 4, 4, "A3")
        c.hline(18, 20, 34 + y, "A4")
        c.hline(27, 29, 34 + y, "A4")
        for i in range(11):
            c.hline(15 + i // 2, 18 + i // 2, 31 + y + i, "C1")
            c.px(19 + i // 2, 31 + y + i, "C3")
            c.hline(29 - i // 2, 32 - i // 2, 31 + y + i, "C3")
            c.px(28 - i // 2, 31 + y + i, "C4")
        # 5x5 golden star badge
        c.px(30, 36 + y, "A1")
        c.hline(28, 32, 37 + y, "A1")
        c.hline(29, 31, 38 + y, "A1")
        c.px(29, 39 + y, "A2")
        c.px(31, 39 + y, "A2")
        c.px(30, 38 + y, "A2")
    elif hero_id == "L2":
        c.rect(15, 30 + y, 18, 4, "C1")
        c.hline(16, 31, 34 + y, "C3")
        c.vline(20, 34 + y, 42 + y, "A1")
        c.vline(27, 34 + y, 42 + y, "A1")
        c.px(20, 42 + y, "A3")
        c.px(27, 42 + y, "A3")
        c.hline(18, 29, 44 + y, "C3")
    elif hero_id == "D1":
        c.rect(17, 30 + y, 14, 3, "C3")
        c.hline(18, 29, 31 + y, "C1")
        for x in range(13, 35, 3):
            c.vline(x, 34 + y, 47, "C3")
    elif hero_id == "N1":
        c.rect(17, 30 + y, 14, 4, "A3")
        c.rect(20, 30 + y, 8, 3, "S2")
        c.hline(17, 30, 34 + y, "C3")
        c.vline(24, 34 + y, 47, "C3")
        for by in (36 + y, 40 + y, 44 + y):
            c.px(23, by, "A3")
    elif hero_id == "E1":
        c.rect(19, 30 + y, 10, 18 - y, "P2")
        c.rect(20, 30 + y, 8, 3, "P1")
        c.vline(18, 31 + y, 47, "C3")
        c.vline(29, 31 + y, 47, "C3")
        c.rect(15, 30 + y, 3, 4, "C1")
        c.rect(30, 30 + y, 3, 4, "C1")
        c.box(13, 40 + y, 4, 4, "C3", "C1")
        c.box(31, 40 + y, 4, 4, "C3", "C2")

    # Neck & ears
    c.rect(20, 26 + y, 8, 6, "S3")
    c.rect(21, 27 + y, 6, 4, "S2")
    c.rect(13, 18 + y, 3, 6, "S3")
    c.rect(14, 19 + y, 2, 4, "S2")
    c.rect(32, 18 + y, 3, 6, "S3")
    c.rect(32, 19 + y, 2, 4, "S2")

    # Lush rounded pixel face
    c.ellipse(24.0, 20.0 + y, 9.2, 8.2, "S2")
    c.rect(16, 13 + y, 16, 13, "S2")
    c.hline(18, 29, 27 + y, "S3")
    c.rect(16, 14 + y, 8, 5, "S1")
    c.rect(16, 19 + y, 4, 5, "S1")
    c.vline(32, 15 + y, 25 + y, "S3")
    c.rect(16, 22 + y, 3, 2, "SB")
    c.rect(29, 22 + y, 3, 2, "SB")
    # Expressive eyes
    c.rect(18, 18 + y, 3, 4, "K")
    c.px(18, 18 + y, "w")
    c.px(19, 18 + y, "w")
    c.rect(27, 18 + y, 3, 4, "K")
    c.px(27, 18 + y, "w")
    c.px(28, 18 + y, "w")
    c.px(24, 22 + y, "S3")
    c.hline(22, 25, 25 + y, "o")

    if hero_id == "R3":
        # Crisp spiky/curly tufts matching portrait & icon silhouettes (not flat oval!)
        c.rect(13, 8 + y, 22, 6, "H2")
        c.ellipse(24.0, 10.6 + y, 11.4, 4.4, "H2")
        # Iconic asymmetric crown spikes (left, tall center-left, center-right, right flare)
        c.rect(13, 4 + y, 4, 5, "H2")
        c.px(14, 3 + y, "H2")
        c.rect(18, 2 + y, 5, 6, "H1")
        c.rect(19, 1 + y, 3, 2, "H1")
        c.rect(24, 3 + y, 5, 5, "H2")
        c.px(26, 2 + y, "H1")
        c.rect(30, 4 + y, 4, 5, "H2")
        c.px(32, 3 + y, "H3")
        # Fluffy temple side tufts
        c.rect(10, 10 + y, 4, 9, "H3")
        c.rect(34, 10 + y, 4, 9, "H3")
        c.px(9, 12 + y, "H3")
        c.px(38, 12 + y, "H3")
        # Jagged bangs
        c.rect(14, 12 + y, 5, 4, "H3")
        c.rect(20, 12 + y, 6, 3, "H2")
        c.px(22, 15 + y, "H3")
        c.rect(27, 12 + y, 6, 4, "H3")
        # Highlights along spikes
        c.rect(15, 6 + y, 6, 2, "H1")
        c.rect(24, 6 + y, 5, 2, "H1")
        c.hline(14, 33, 11 + y, "H3")
        # Glasses
        c.box(15, 17 + y, 8, 6, "K", "gl1")
        c.box(25, 17 + y, 8, 6, "K", "gl1")
        c.hline(23, 24, 19 + y, "K")
        c.hline(13, 14, 19 + y, "K")
        c.hline(33, 34, 19 + y, "K")
        c.rect(18, 19 + y, 3, 3, "K")
        c.px(17, 18 + y, "w")
        c.rect(27, 19 + y, 3, 3, "K")
        c.px(26, 18 + y, "w")
        c.hline(16, 21, 21 + y, "gl2")
        c.hline(26, 31, 21 + y, "gl2")
    elif hero_id == "L2":
        c.ellipse(24.0, 11.2 + y, 11.6, 5.4, "H2")
        c.ellipse(12.5, 21.5 + y, 4.0, 9.2, "H3")
        c.ellipse(35.5, 21.5 + y, 4.0, 9.2, "H3")
        c.ellipse(11.0, 24.5 + y, 3.2, 5.2, "H2")
        c.ellipse(37.0, 24.5 + y, 3.2, 5.2, "H2")
        c.rect(13, 27 + y, 4, 5, "H4")
        c.rect(31, 27 + y, 4, 5, "H4")
        c.rect(14, 12 + y, 5, 5, "H2")
        c.rect(29, 12 + y, 5, 5, "H2")
        c.rect(18, 12 + y, 5, 4, "H3")
        c.rect(25, 12 + y, 5, 4, "H3")
        c.ellipse(20.0, 8.2 + y, 5.0, 1.8, "H1")
        c.ellipse(29.0, 8.6 + y, 3.5, 1.5, "H1")
        c.vline(11, 18 + y, 26 + y, "H1")
        c.vline(36, 18 + y, 26 + y, "H1")
        # Curved white headphones with >=4px top margin
        c.hline(17, 30, 4 + y, "A1")
        c.hline(14, 33, 5 + y, "A1")
        c.hline(13, 34, 6 + y, "A2")
        c.rect(10, 7 + y, 3, 6, "A1")
        c.rect(35, 7 + y, 3, 6, "A1")
        c.rect(9, 11 + y, 2, 6, "A2")
        c.rect(37, 11 + y, 2, 6, "A2")
        c.rounded_rect(7, 15 + y, 6, 11, "A1", "A4")
        c.rect(9, 17 + y, 2, 7, "A2")
        c.rounded_rect(35, 15 + y, 6, 11, "A1", "A4")
        c.rect(37, 17 + y, 2, 7, "A2")
    elif hero_id == "D1":
        c.ellipse(24.0, 10.5 + y, 12.0, 6.0, "H2")
        c.ellipse(17.0, 7.2 + y, 5.4, 3.4, "H2")
        c.ellipse(24.5, 6.0 + y, 5.6, 3.4, "H1")
        c.ellipse(31.5, 8.0 + y, 5.0, 3.4, "H2")
        c.rect(10, 11 + y, 4, 10, "H3")
        c.rect(34, 11 + y, 4, 10, "H3")
        c.rect(14, 12 + y, 6, 4, "H2")
        c.rect(20, 12 + y, 5, 5, "H3")
        c.rect(26, 12 + y, 7, 4, "H2")
        c.px(28, 16 + y, "H3")
        c.ellipse(20.0, 7.0 + y, 4.5, 1.8, "H1")
        c.ellipse(28.5, 7.5 + y, 3.5, 1.6, "H1")
        c.hline(14, 33, 11 + y, "H3")
    elif hero_id == "N1":
        # High bun with >=3px top breathing room
        c.ellipse(24.0, 6.4 + y, 7.0, 4.2, "H2")
        c.ellipse(22.2, 5.3 + y, 4.0, 2.2, "H1")
        c.hline(18, 30, 9 + y, "H3")
        c.rect(17, 9 + y, 14, 2, "A1")
        c.hline(18, 29, 10 + y, "A2")
        c.ellipse(24.0, 13.5 + y, 11.4, 4.5, "H2")
        c.rect(11, 13 + y, 4, 12, "H3")
        c.rect(33, 13 + y, 4, 12, "H3")
        c.rect(14, 13 + y, 7, 4, "H2")
        c.rect(27, 13 + y, 7, 4, "H2")
        c.px(17, 17 + y, "H3")
        c.px(30, 17 + y, "H3")
        c.hline(15, 22, 12 + y, "H1")
        c.hline(26, 31, 12 + y, "H1")
    elif hero_id == "E1":
        c.rect(11, 14 + y, 4, 9, "H2")
        c.rect(33, 14 + y, 4, 9, "H2")
        c.vline(11, 16 + y, 22 + y, "H3")
        c.vline(36, 16 + y, 22 + y, "H3")
        c.rect(14, 14 + y, 20, 2, "H3")
        c.ellipse(23.5, 10.6 + y, 11.6, 6.2, "A2")
        c.ellipse(20.6, 8.2 + y, 6.0, 2.6, "A1")
        c.rect(22, 3 + y, 4, 2, "A3")
        c.vline(24, 5 + y, 13 + y, "A3")
        # Crisp visor brim with generous right breathing room (max x=37, outline=38 -> 9px margin!)
        c.rect(13, 14 + y, 24, 3, "A2")
        c.rect(15, 16 + y, 23, 2, "A3")
        c.hline(22, 36, 14 + y, "A1")
        c.hline(14, 35, 17 + y, "A4")

    c.auto_outline("O")
    return c


# ---------------------------------------------------------------------------
# 4. SEATED SIDE VIEW (28x40, facing RIGHT; left is mirrored cleanly!)
# ---------------------------------------------------------------------------

def _seated_side_body(hero_id: str, pose: str) -> PixelCanvas:
    """Refined 28x40 side-profile seated character with organic head & clear raise-hand."""
    c = PixelCanvas(28, 40)

    # Seated legs & shoes
    c.rect(7, 29, 13, 5, "P2")
    c.hline(8, 19, 29, "P1")
    c.hline(8, 18, 33, "P3")
    c.rect(15, 32, 5, 6, "P2")
    c.vline(19, 32, 37, "P3")
    c.rect(15, 37, 7, 2, "sh1")
    c.hline(15, 21, 38, "sh2")

    # Cozy rounded torso
    c.rect(6, 20, 12, 10, "C2")
    c.hline(8, 16, 19, "C2")
    c.rect(7, 21, 4, 8, "C1")
    c.rect(15, 21, 3, 8, "C3")
    c.hline(7, 17, 29, "C3")
    if hero_id == "R3":
        c.rect(14, 20, 4, 3, "A3")
        c.px(16, 24, "A1")
        c.px(17, 24, "A2")
    elif hero_id == "N1":
        c.rect(13, 20, 4, 2, "A3")
    elif hero_id == "E1":
        c.rect(15, 20, 3, 3, "P2")
        c.vline(15, 21, 28, "C3")
    elif hero_id == "L2":
        c.rect(4, 19, 4, 4, "C1")
        c.hline(4, 7, 22, "C3")
    elif hero_id == "D1":
        c.hline(9, 16, 20, "C3")
        c.vline(10, 22, 28, "C3")
        c.vline(14, 22, 28, "C3")

    # Neck
    c.rect(11, 18, 4, 3, "S3")
    c.px(13, 19, "S2")

    # Rounder 16-bit side-3/4 head facing right
    c.ellipse(13.8, 12.6, 6.2, 5.8, "S2")
    c.rect(9, 8, 10, 9, "S2")
    c.rect(10, 9, 6, 4, "S1")
    c.hline(10, 18, 18, "S3")
    c.px(20, 13, "S2")  # crisp cute nose
    c.px(19, 16, "o")  # friendly smile
    c.px(15, 15, "SB")  # blush
    c.rect(16, 12, 2, 3, "K")
    c.px(16, 12, "w")

    # Iconic rounded side-profile hair & accessories
    if hero_id == "R3":
        c.ellipse(12.2, 6.8, 7.6, 3.8, "H2")
        c.px(7, 2, "H2")
        c.px(11, 1, "H1")
        c.px(15, 2, "H2")
        c.ellipse(7.0, 11.5, 3.2, 4.8, "H3")
        c.rect(6, 13, 3, 4, "H4")
        c.rect(15, 8, 5, 3, "H2")
        c.px(19, 10, "H3")
        c.ellipse(11.0, 5.2, 3.4, 1.4, "H1")
        # Side glasses
        c.box(15, 11, 5, 4, "K", "gl1")
        c.hline(11, 15, 12, "K")
        c.rect(17, 12, 2, 2, "K")
        c.px(16, 12, "w")
    elif hero_id == "L2":
        # Flowing wavy purple hair curving naturally down back
        c.ellipse(11.8, 7.5, 7.4, 3.6, "H2")
        c.ellipse(6.4, 13.5, 3.6, 6.2, "H3")
        c.ellipse(5.5, 17.5, 2.8, 3.2, "H2")
        c.rect(15, 9, 5, 3, "H2")
        c.px(18, 11, "H3")
        c.ellipse(10.5, 6.0, 3.2, 1.4, "H1")
        c.vline(5, 12, 16, "H1")
        # White headphone band + sculpted earcup
        c.rect(9, 3, 5, 2, "A1")
        c.vline(10, 5, 11, "A1")
        c.vline(11, 5, 11, "A2")
        c.rounded_rect(8, 11, 5, 6, "A1", "A4")
        c.rect(10, 12, 2, 4, "A2")
    elif hero_id == "D1":
        # Fluffy scalloped chestnut curls
        c.ellipse(12.2, 6.8, 7.4, 3.8, "H2")
        c.ellipse(8.2, 4.6, 3.2, 2.2, "H2")
        c.ellipse(13.2, 4.0, 3.5, 2.2, "H1")
        c.ellipse(6.8, 11.2, 3.4, 4.6, "H3")
        c.px(3, 11, "H3")
        c.rect(15, 8, 6, 3, "H2")
        c.px(20, 10, "H3")
        c.hline(9, 14, 5, "H1")
        c.rect(11, 13, 2, 3, "S3")
    elif hero_id == "N1":
        # Iconic big rounded high back-top bun + gold hairband!
        c.ellipse(6.5, 4.8, 4.4, 3.8, "H2")
        c.ellipse(5.6, 3.8, 2.3, 1.8, "H1")
        c.rect(9, 6, 2, 4, "A1")
        c.px(10, 9, "A2")
        c.ellipse(12.8, 8.2, 6.8, 3.2, "H2")
        c.ellipse(7.8, 12.2, 3.0, 4.2, "H3")
        c.rect(15, 8, 5, 3, "H2")
        c.px(19, 10, "H3")
        c.hline(10, 16, 7, "H1")
        c.rect(11, 13, 2, 3, "S3")
    elif hero_id == "E1":
        c.ellipse(7.8, 12.8, 3.2, 3.6, "H2")
        c.rect(11, 13, 2, 3, "S3")
        # Rounded green baseball cap + bold forward brim ending cleanly at x=21 (outline x=22)
        c.ellipse(12.2, 7.6, 6.8, 3.8, "A2")
        c.ellipse(10.8, 6.0, 3.5, 1.7, "A1")
        c.px(12, 3, "A3")
        c.rect(12, 9, 9, 2, "A2")
        c.hline(13, 21, 10, "A3")
        c.hline(16, 20, 9, "A1")
        c.hline(7, 20, 11, "A4")

    # Arm pose layer (idle / typing / high unobstructed raise-hand clear of cap brim!)
    if pose == "typing":
        c.rect(11, 22, 5, 4, "C1")
        c.rect(15, 24, 7, 3, "C2")
        c.hline(15, 21, 26, "C3")
        c.rect(22, 24, 3, 3, "S2")
        c.px(22, 24, "S1")
    elif pose == "raise-hand":
        if hero_id == "E1":
            # Forward-and-up raised arm at x=24..26 with >=2px clear air gap from cap brim (x<=21)!
            c.rect(12, 22, 5, 4, "C1")
            c.rect(16, 21, 7, 3, "C2")
            c.rect(24, 11, 3, 12, "C2")
            c.vline(26, 11, 22, "C3")
            c.rect(23, 20, 2, 3, "C2")
            # Open waving hand held HIGH above cap visor line (y=6..10, x=24..26)!
            c.rect(24, 6, 3, 5, "S2")
            c.px(24, 6, "S1")
            c.px(25, 5, "S1")
            c.px(26, 6, "S2")
        else:
            c.rect(12, 22, 5, 4, "C1")
            c.rect(16, 21, 5, 3, "C2")
            c.rect(21, 14, 4, 9, "C2")
            c.vline(24, 14, 22, "C3")
            c.rect(22, 9, 4, 5, "S2")
            c.px(22, 9, "S1")
            c.px(23, 8, "S1")
            c.px(25, 8, "S2")
    else:
        c.rect(11, 22, 4, 6, "C1")
        c.rect(14, 26, 6, 3, "C2")
        c.hline(14, 19, 28, "C3")
        c.rect(20, 26, 3, 3, "S2")
        c.px(20, 26, "S1")

    c.auto_outline("O")
    return c


# ---------------------------------------------------------------------------
# 5. SEATED FRONT VIEW (32x40) — Commander behind executive desk
# ---------------------------------------------------------------------------

def _seated_front_body(hero_id: str, pose: str) -> PixelCanvas:
    c = PixelCanvas(32, 40)
    portrait = _build_portrait_base(hero_id, y_off=1)
    painters = {
        "R3": _portrait_hair_R3,
        "L2": _portrait_hair_L2,
        "D1": _portrait_hair_D1,
        "N1": _portrait_hair_N1,
        "E1": _portrait_hair_E1,
    }
    painters[hero_id](portrait, 1)
    c.blit(portrait, 0, 2)

    # Lower torso neatly tucked behind executive desk
    c.rect(7, 33, 18, 6, "C2")
    c.rect(8, 33, 4, 6, "C1")
    c.rect(21, 33, 4, 6, "C3")
    if hero_id == "R3":
        c.rect(14, 33, 4, 6, "A3")
        c.vline(15, 33, 38, "A4")

    if pose == "typing":
        c.rect(7, 32, 5, 5, "C1")
        c.rect(20, 32, 5, 5, "C3")
        c.rect(11, 35, 3, 3, "S2")
        c.px(11, 35, "S1")
        c.rect(18, 35, 3, 3, "S2")
        c.px(18, 35, "S1")
    elif pose == "raise-hand":
        c.rect(25, 19, 4, 11, "C2")
        c.vline(28, 19, 29, "C3")
        c.rect(25, 14, 4, 5, "S2")
        c.px(26, 14, "S1")
        c.rect(11, 35, 3, 3, "S2")
    else:
        c.rect(9, 35, 3, 3, "S2")
        c.rect(20, 35, 3, 3, "S2")

    c.auto_outline("O")
    return c


# ---------------------------------------------------------------------------
# 6. STATUS BUBBLES (16x16)
# ---------------------------------------------------------------------------

def _build_bubble_base(fill_hi: str, fill_mid: str, fill_lo: str) -> PixelCanvas:
    c = PixelCanvas(16, 16)
    c.rounded_rect(1, 1, 14, 11, fill_mid, "O")
    c.hline(3, 12, 2, fill_hi)
    c.hline(3, 12, 10, fill_lo)
    c.vline(2, 3, 9, fill_hi)
    c.vline(13, 3, 9, fill_lo)
    c.rect(5, 11, 4, 2, fill_mid)
    c.px(5, 13, fill_lo)
    c.px(6, 13, fill_mid)
    c.px(4, 12, "O")
    c.px(4, 13, "O")
    c.px(5, 14, "O")
    c.px(6, 14, "O")
    c.px(7, 13, "O")
    c.px(8, 12, "O")
    return c


def build_bubbles() -> dict[str, dict[str, object]]:
    out: dict[str, dict[str, object]] = {}

    q = _build_bubble_base("by1", "by2", "by3")
    q.stamp_ascii(
        5, 3,
        [".###.", "##.##", "...##", "..##.", "..##.", ".....", "..##."],
        {"#": "O"},
    )
    out["question"] = q.encode()

    a = _build_bubble_base("br1", "br2", "br2")
    a.stamp_ascii(6, 3, [".##.", ".##.", ".##.", ".##.", "....", ".##."], {"#": "w"})
    out["alert"] = a.encode()

    ch = _build_bubble_base("bg1", "bg2", "bg2")
    ch.stamp_ascii(4, 4, [".....##", "....##.", "##.##..", ".###...", "..#...."], {"#": "w"})
    out["check"] = ch.encode()

    hg = _build_bubble_base("wl1", "wl2", "wl3")
    hg.stamp_ascii(5, 3, ["#####", ".###.", "..#..", ".###.", "#####"], {"#": "O"})
    out["hourglass"] = hg.encode()

    th = _build_bubble_base("w", "wl1", "wl3")
    th.rect(4, 6, 2, 2, "O")
    th.rect(7, 6, 2, 2, "O")
    th.rect(10, 6, 2, 2, "O")
    out["thought"] = th.encode()

    st = _build_bubble_base("g", "G", "ch1")
    st.rect(6, 4, 4, 4, "O")
    out["stop"] = st.encode()

    sl = _build_bubble_base("bb1", "bb2", "bb2")
    sl.stamp_ascii(5, 3, ["..###", ".##..", "##...", ".##..", "..###"], {"#": "w"})
    out["sleep"] = sl.encode()

    lt = _build_bubble_base("w", "wl1", "wl3")
    lt.box(4, 4, 8, 5, "O", "w")
    lt.px(5, 5, "O")
    lt.px(10, 5, "O")
    lt.px(6, 6, "O")
    lt.px(9, 6, "O")
    lt.hline(7, 8, 7, "O")
    out["letter"] = lt.encode()

    fl = _build_bubble_base("w", "wl1", "wl3")
    fl.box(5, 3, 6, 7, "O", "w")
    fl.hline(6, 8, 5, "ch2")
    fl.hline(6, 9, 7, "ch2")
    out["file"] = fl.encode()

    return out


def generate_all(root: Path) -> None:
    out_dir = root / "src/renderer/src/assets/pixel-tower"
    out_dir.mkdir(parents=True, exist_ok=True)
    export_palette_json(out_dir / "palette.json")

    sprites: dict[str, dict[str, object]] = {}
    for hero in HERO_IDS:
        sprites[f"icon:{hero}"] = build_icon_sprite(hero).encode()
        sprites[f"portrait:{hero}"] = build_portrait_sprite(hero).encode()
        sprites[f"bust:{hero}"] = build_bust_sprite(hero).encode()
        for pose in ("idle", "typing", "raise-hand"):
            sprites[f"seated-right:{hero}:{pose}"] = _seated_side_body(hero, pose).encode()
            sprites[f"seated-front:{hero}:{pose}"] = _seated_front_body(hero, pose).encode()

    parts_payload = {
        "artVersion": "m1-v4",
        "sizes": {
            "icon": 16,
            "portrait": 32,
            "bust": 48,
            "seatedSide": {"width": 28, "height": 40},
            "seatedFront": {"width": 32, "height": 40},
            "bubble": 16,
        },
        "sprites": sprites,
    }
    (out_dir / "people-parts.json").write_text(
        json.dumps(parts_payload, separators=(",", ":")) + "\n",
        encoding="utf-8",
    )

    roster_entries: dict[str, object] = {}
    for mascot_id in ALL_MASCOT_IDS:
        hero = mascot_id if mascot_id in HERO_IDS else M1_TEMP_MAPPING[mascot_id]
        roster_entries[mascot_id] = {
            "hero": hero,
            "designed": mascot_id in HERO_IDS,
            "colors": CHAR_COLORS[hero],
        }

    roster_payload = {
        "artVersion": "m1-v4",
        "mascotIds": ALL_MASCOT_IDS,
        "heroes": list(HERO_IDS),
        "tempMapping": M1_TEMP_MAPPING,
        "roster": roster_entries,
    }
    (out_dir / "people-roster.json").write_text(
        json.dumps(roster_payload, indent=2) + "\n",
        encoding="utf-8",
    )

    bubbles_payload = {"size": 16, "bubbles": build_bubbles()}
    (out_dir / "bubbles.json").write_text(
        json.dumps(bubbles_payload, separators=(",", ":")) + "\n",
        encoding="utf-8",
    )
    print(f"Generated people-parts.json v2 ({len(sprites)} sprites)")


if __name__ == "__main__":
    generate_all(Path(__file__).resolve().parents[3])
