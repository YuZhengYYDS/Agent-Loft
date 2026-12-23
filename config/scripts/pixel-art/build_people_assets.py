"""M2 layered authoring generator for Living Pixel Tower pixel people system.

Generates compact, synchronous indexed-palette JSON bundles:
  - src/renderer/src/assets/pixel-tower/palette.json
  - src/renderer/src/assets/pixel-tower/people-parts.json
  - src/renderer/src/assets/pixel-tower/people-outfits.json
  - src/renderer/src/assets/pixel-tower/people-roster.json
  - src/renderer/src/assets/pixel-tower/bubbles.json

Covers:
  - 32 original handcrafted 16-bit characters (20 legacy + 12 new)
  - 4 views + front seated for ALL 32 characters
  - 9 composable outfits across all views with crown-tucking
  - 10 animated multi-frame poses
  - 9 status bubbles (multi-frame animations, zero text letters)
"""

from __future__ import annotations

import gzip
import json
from pathlib import Path

from palette import export_palette_json
from people_hair_styles import (
    paint_bust_hair,
    paint_icon_hair,
    paint_portrait_hair,
    paint_seated_side_hair,
)
from people_outfits import build_all_outfits
from people_roster_data import ALL_32_IDS, LEGACY_MASCOT_IDS, NEW_MASCOT_IDS, ROSTER_SPECS
from pixel_canvas import PixelCanvas

ART_VERSION = "m2-v3"

TORSO_STYLES: tuple[str, ...] = (
    "blazer_star",
    "blazer",
    "hoodie",
    "sweater",
    "blouse",
    "jacket",
    "vest",
    "turtleneck",
    "cardigan",
)

FACE_EXPRS: tuple[str, ...] = ("normal", "blink", "happy", "weary", "focused", "glance")


# ---------------------------------------------------------------------------
# 1. ICON BASES (16x16, per torsoStyle)
# ---------------------------------------------------------------------------

def _build_icon_base(torso_style: str) -> PixelCanvas:
    c = PixelCanvas(16, 16)
    c.rect(3, 8, 1, 3, "S3"); c.rect(12, 8, 1, 3, "S3")
    c.rect(4, 6, 8, 7, "S2"); c.hline(5, 10, 13, "S3")
    c.rect(5, 7, 5, 2, "S1"); c.vline(11, 7, 12, "S3")
    c.px(4, 11, "SB"); c.px(11, 11, "SB")
    c.rect(5, 9, 2, 2, "K"); c.px(5, 9, "w")
    c.rect(9, 9, 2, 2, "K"); c.px(9, 9, "w")
    c.hline(7, 8, 12, "o")
    c.rect(5, 14, 6, 2, "C2"); c.rect(6, 14, 4, 1, "C1")
    if torso_style == "blazer_star":
        c.hline(7, 8, 14, "A3"); c.px(10, 15, "A1")
    elif torso_style == "blazer":
        c.hline(7, 8, 14, "w")
    elif torso_style == "turtleneck":
        c.rect(6, 13, 4, 2, "C3"); c.hline(6, 9, 13, "C2")
    elif torso_style == "vest":
        c.hline(7, 8, 14, "w"); c.px(6, 15, "C3"); c.px(9, 15, "C3")
    elif torso_style == "cardigan":
        c.rect(7, 14, 2, 2, "w")
    return c


# ---------------------------------------------------------------------------
# 2. PORTRAIT & SEATED-FRONT TORSO + HEAD BASES (32x32 / 32x40)
# ---------------------------------------------------------------------------

def _paint_portrait_torso(c: PixelCanvas, torso_style: str, y_off: int = 1) -> None:
    c.rect(13, 20 + y_off, 6, 5, "S3"); c.rect(14, 21 + y_off, 4, 3, "S2")
    c.rect(6, 24 + y_off, 20, 8 - y_off, "C2"); c.hline(8, 23, 23 + y_off, "C2")
    c.rect(7, 25 + y_off, 4, 7 - y_off, "C1"); c.rect(21, 25 + y_off, 5, 7 - y_off, "C3")
    c.vline(25, 25 + y_off, 31, "C4")

    if torso_style in ("blazer_star", "blazer"):
        c.rect(12, 23 + y_off, 8, 9 - y_off, "w")
        c.vline(15, 25 + y_off, 31, "g")
        c.rect(11, 23 + y_off, 3, 3, "w"); c.rect(18, 23 + y_off, 3, 3, "w")
        c.px(12, 26 + y_off, "g"); c.px(19, 26 + y_off, "g")
        c.line(10, 23 + y_off, 14, 31, "C3"); c.line(11, 23 + y_off, 15, 31, "C1")
        c.line(21, 23 + y_off, 17, 31, "C3"); c.line(20, 23 + y_off, 16, 31, "C2")
        if torso_style == "blazer_star":
            c.px(20, 26 + y_off, "A1"); c.hline(19, 21, 27 + y_off, "A1")
            c.px(19, 28 + y_off, "A2"); c.px(21, 28 + y_off, "A2"); c.px(20, 28 + y_off, "A1")
    elif torso_style == "hoodie":
        c.rect(10, 23 + y_off, 12, 3, "C1"); c.hline(11, 20, 25 + y_off, "C3")
        c.vline(13, 26 + y_off, 30, "w"); c.vline(18, 26 + y_off, 30, "w")
        c.px(13, 30, "g"); c.px(18, 30, "g")
    elif torso_style == "sweater":
        c.rect(11, 23 + y_off, 10, 2, "C3"); c.hline(12, 19, 23 + y_off, "C1")
        for x in range(8, 24, 3):
            c.vline(x, 26 + y_off, 31, "C3")
    elif torso_style == "blouse":
        c.rect(11, 23 + y_off, 10, 3, "w"); c.rect(13, 24 + y_off, 6, 2, "S2")
        c.hline(12, 19, 26 + y_off, "C3"); c.px(16, 28 + y_off, "w"); c.px(16, 30, "w")
    elif torso_style == "jacket":
        c.rect(12, 23 + y_off, 8, 9 - y_off, "P2"); c.rect(13, 23 + y_off, 6, 2, "P1")
        c.vline(11, 24 + y_off, 31, "C3"); c.vline(20, 24 + y_off, 31, "C3")
        c.rect(10, 23 + y_off, 2, 3, "C1"); c.rect(20, 23 + y_off, 2, 3, "C1")
    elif torso_style == "vest":
        c.rect(6, 25 + y_off, 4, 7 - y_off, "w"); c.rect(22, 25 + y_off, 4, 7 - y_off, "g")
        c.rect(12, 23 + y_off, 8, 4, "w"); c.line(12, 24 + y_off, 16, 28 + y_off, "C3")
        c.line(19, 24 + y_off, 16, 28 + y_off, "C3"); c.vline(16, 28 + y_off, 31, "C4")
    elif torso_style == "turtleneck":
        c.rect(12, 21 + y_off, 8, 4, "C3"); c.hline(13, 18, 21 + y_off, "C1")
        c.hline(12, 19, 24 + y_off, "C4")
    elif torso_style == "cardigan":
        c.rect(13, 23 + y_off, 6, 9 - y_off, "w"); c.vline(12, 24 + y_off, 31, "C3")
        c.vline(19, 24 + y_off, 31, "C3"); c.px(12, 27 + y_off, "gold1"); c.px(12, 30, "gold1")


def _paint_portrait_head(c: PixelCanvas, expr: str = "normal", y_off: int = 1) -> None:
    c.rect(8, 14 + y_off, 2, 4, "S3"); c.px(8, 15 + y_off, "S2")
    c.rect(22, 14 + y_off, 2, 4, "S3"); c.px(23, 15 + y_off, "S2")
    c.ellipse(16.0, 15.2 + y_off, 6.8, 6.4, "S2")
    c.rect(10, 10 + y_off, 12, 10, "S2"); c.hline(11, 20, 21 + y_off, "S3")
    c.rect(10, 11 + y_off, 6, 4, "S1"); c.rect(10, 15 + y_off, 3, 4, "S1")
    c.vline(21, 12 + y_off, 19 + y_off, "S3")
    c.rect(10, 17 + y_off, 2, 1, "SB"); c.rect(20, 17 + y_off, 2, 1, "SB")

    if expr == "blink":
        c.hline(11, 13, 16 + y_off, "K"); c.hline(18, 20, 16 + y_off, "K")
        c.hline(14, 17, 19 + y_off, "o")
    elif expr == "happy":
        c.px(11, 15 + y_off, "K"); c.px(12, 14 + y_off, "K"); c.px(13, 15 + y_off, "K")
        c.px(18, 15 + y_off, "K"); c.px(19, 14 + y_off, "K"); c.px(20, 15 + y_off, "K")
        c.rect(14, 18 + y_off, 4, 2, "o"); c.hline(15, 16, 19 + y_off, "SB")
    elif expr == "weary":
        c.hline(11, 13, 15 + y_off, "S3"); c.hline(18, 20, 15 + y_off, "S3")
        c.hline(11, 13, 16 + y_off, "K"); c.hline(18, 20, 16 + y_off, "K")
        c.hline(15, 16, 19 + y_off, "o"); c.px(14, 20 + y_off, "o"); c.px(17, 20 + y_off, "o")
    elif expr == "focused":
        c.rect(11, 15 + y_off, 2, 2, "K"); c.px(11, 15 + y_off, "w")
        c.rect(19, 15 + y_off, 2, 2, "K"); c.px(19, 15 + y_off, "w")
        c.hline(15, 16, 19 + y_off, "o")
    elif expr == "glance":
        c.rect(12, 14 + y_off, 2, 3, "K"); c.px(12, 14 + y_off, "w")
        c.rect(20, 14 + y_off, 2, 3, "K"); c.px(20, 14 + y_off, "w")
        c.hline(15, 17, 19 + y_off, "o")
    else:
        c.rect(11, 14 + y_off, 2, 3, "K"); c.px(11, 14 + y_off, "w")
        c.rect(19, 14 + y_off, 2, 3, "K"); c.px(19, 14 + y_off, "w")
        c.hline(14, 17, 19 + y_off, "o")


def _build_portrait_base(torso_style: str) -> PixelCanvas:
    c = PixelCanvas(32, 32)
    _paint_portrait_torso(c, torso_style, y_off=1)
    _paint_portrait_head(c, "normal", y_off=1)
    return c


def _build_seated_front_torso(torso_style: str) -> PixelCanvas:
    c = PixelCanvas(32, 40)
    pt = PixelCanvas(32, 32)
    _paint_portrait_torso(pt, torso_style, y_off=1)
    c.blit(pt, 0, 2)
    c.rect(7, 33, 18, 6, "C2"); c.rect(8, 33, 4, 6, "C1"); c.rect(21, 33, 4, 6, "C3")
    if torso_style in ("blazer_star", "blazer"):
        c.rect(14, 33, 4, 6, "w"); c.vline(15, 33, 38, "g")
    elif torso_style == "jacket":
        c.rect(13, 33, 6, 6, "P2")
    elif torso_style == "cardigan":
        c.rect(14, 33, 4, 6, "w")
    return c


def _build_seated_front_head(expr: str) -> PixelCanvas:
    c = PixelCanvas(32, 32)
    _paint_portrait_head(c, expr, y_off=1)
    return c


# ---------------------------------------------------------------------------
# 3. BUST BASES (48x48, per torsoStyle)
# ---------------------------------------------------------------------------

def _build_bust_base(torso_style: str) -> PixelCanvas:
    c = PixelCanvas(48, 48)
    y = 2
    c.rect(10, 32 + y, 28, 16 - y, "C2"); c.hline(12, 35, 31 + y, "C2"); c.hline(14, 33, 30 + y, "C2")
    c.rect(11, 33 + y, 6, 15 - y, "C1"); c.rect(32, 33 + y, 6, 15 - y, "C3")
    c.vline(37, 34 + y, 47, "C4"); c.vline(15, 36 + y, 47, "C3"); c.vline(32, 36 + y, 47, "C4")

    if torso_style in ("blazer_star", "blazer"):
        c.rect(19, 30 + y, 10, 18 - y, "w"); c.vline(23, 33 + y, 47, "g")
        c.rect(17, 30 + y, 4, 4, "w"); c.rect(27, 30 + y, 4, 4, "w")
        c.hline(18, 20, 34 + y, "g"); c.hline(27, 29, 34 + y, "g")
        for i in range(11):
            c.hline(15 + i // 2, 18 + i // 2, 31 + y + i, "C1"); c.px(19 + i // 2, 31 + y + i, "C3")
            c.hline(29 - i // 2, 32 - i // 2, 31 + y + i, "C3"); c.px(28 - i // 2, 31 + y + i, "C4")
        if torso_style == "blazer_star":
            c.px(30, 36 + y, "A1"); c.hline(28, 32, 37 + y, "A1"); c.hline(29, 31, 38 + y, "A1")
            c.px(29, 39 + y, "A2"); c.px(31, 39 + y, "A2"); c.px(30, 38 + y, "A2")
    elif torso_style == "hoodie":
        c.rect(15, 30 + y, 18, 4, "C1"); c.hline(16, 31, 34 + y, "C3")
        c.vline(20, 34 + y, 42 + y, "w"); c.vline(27, 34 + y, 42 + y, "w")
        c.px(20, 42 + y, "g"); c.px(27, 42 + y, "g"); c.hline(18, 29, 44 + y, "C3")
    elif torso_style == "sweater":
        c.rect(17, 30 + y, 14, 3, "C3"); c.hline(18, 29, 31 + y, "C1")
        for x in range(13, 35, 3):
            c.vline(x, 34 + y, 47, "C3")
    elif torso_style == "blouse":
        c.rect(17, 30 + y, 14, 4, "w"); c.rect(20, 30 + y, 8, 3, "S2")
        c.hline(17, 30, 34 + y, "C3"); c.vline(24, 34 + y, 47, "C3")
        for by in (36 + y, 40 + y, 44 + y):
            c.px(23, by, "w")
    elif torso_style == "jacket":
        c.rect(19, 30 + y, 10, 18 - y, "P2"); c.rect(20, 30 + y, 8, 3, "P1")
        c.vline(18, 31 + y, 47, "C3"); c.vline(29, 31 + y, 47, "C3")
        c.rect(15, 30 + y, 3, 4, "C1"); c.rect(30, 30 + y, 3, 4, "C1")
        c.box(13, 40 + y, 4, 4, "C3", "C1"); c.box(31, 40 + y, 4, 4, "C3", "C2")
    elif torso_style == "vest":
        c.rect(10, 33 + y, 5, 15 - y, "w"); c.rect(33, 33 + y, 5, 15 - y, "g")
        c.rect(18, 30 + y, 12, 7, "w")
        for i in range(7):
            c.hline(18 + i, 29 - i, 31 + y + i, "w")
        c.vline(24, 38 + y, 47, "C4"); c.px(23, 40 + y, "gold1"); c.px(23, 44 + y, "gold1")
    elif torso_style == "turtleneck":
        c.rect(18, 27 + y, 12, 6, "C3"); c.hline(19, 28, 27 + y, "C1")
        c.hline(18, 29, 30 + y, "C2"); c.hline(18, 29, 32 + y, "C4")
    elif torso_style == "cardigan":
        c.rect(20, 30 + y, 8, 18 - y, "w"); c.vline(19, 31 + y, 47, "C3"); c.vline(28, 31 + y, 47, "C3")
        for by in (36 + y, 40 + y, 44 + y):
            c.px(18, by, "gold1")

    c.rect(20, 26 + y, 8, 6, "S3"); c.rect(21, 27 + y, 6, 4, "S2")
    c.rect(13, 18 + y, 3, 6, "S3"); c.rect(14, 19 + y, 2, 4, "S2")
    c.rect(32, 18 + y, 3, 6, "S3"); c.rect(32, 19 + y, 2, 4, "S2")
    c.ellipse(24.0, 20.0 + y, 9.2, 8.2, "S2")
    c.rect(16, 13 + y, 16, 13, "S2"); c.hline(18, 29, 27 + y, "S3")
    c.rect(16, 14 + y, 8, 5, "S1"); c.rect(16, 19 + y, 4, 5, "S1")
    c.vline(32, 15 + y, 25 + y, "S3")
    c.rect(16, 22 + y, 3, 2, "SB"); c.rect(29, 22 + y, 3, 2, "SB")
    c.rect(18, 18 + y, 3, 4, "K"); c.px(18, 18 + y, "w"); c.px(19, 18 + y, "w")
    c.rect(27, 18 + y, 3, 4, "K"); c.px(27, 18 + y, "w"); c.px(28, 18 + y, "w")
    c.px(24, 22 + y, "S3"); c.hline(22, 25, 25 + y, "o")
    return c


# ---------------------------------------------------------------------------
# 4. SEATED SIDE TORSO + HEAD + ARMS (28x40, facing RIGHT)
# ---------------------------------------------------------------------------

def _build_seated_right_torso(torso_style: str) -> PixelCanvas:
    c = PixelCanvas(28, 40)
    # Legs & shoes
    c.rect(7, 29, 13, 5, "P2"); c.hline(8, 19, 29, "P1"); c.hline(8, 18, 33, "P3")
    c.rect(15, 32, 5, 6, "P2"); c.vline(19, 32, 37, "P3")
    c.rect(15, 37, 7, 2, "sh1"); c.hline(15, 21, 38, "sh2")
    # Cozy rounded torso
    c.rect(6, 20, 12, 10, "C2"); c.hline(8, 16, 19, "C2")
    c.rect(7, 21, 4, 8, "C1"); c.rect(15, 21, 3, 8, "C3"); c.hline(7, 17, 29, "C3")
    if torso_style == "blazer_star":
        c.rect(14, 20, 4, 3, "w"); c.px(16, 24, "A1"); c.px(17, 24, "A2")
    elif torso_style == "blazer":
        c.rect(14, 20, 4, 3, "w")
    elif torso_style == "blouse":
        c.rect(13, 20, 4, 2, "w")
    elif torso_style == "jacket":
        c.rect(15, 20, 3, 3, "P2"); c.vline(15, 21, 28, "C3")
    elif torso_style == "hoodie":
        c.rect(4, 19, 4, 4, "C1"); c.hline(4, 7, 22, "C3")
    elif torso_style == "sweater":
        c.hline(9, 16, 20, "C3"); c.vline(10, 22, 28, "C3"); c.vline(14, 22, 28, "C3")
    elif torso_style == "vest":
        c.rect(14, 20, 4, 3, "w"); c.rect(7, 22, 3, 6, "w")
    elif torso_style == "turtleneck":
        c.rect(10, 18, 6, 3, "C3"); c.hline(11, 15, 18, "C1")
    elif torso_style == "cardigan":
        c.rect(15, 20, 3, 8, "w"); c.px(14, 24, "gold1")
    # Neck
    c.rect(11, 18, 4, 3, "S3"); c.px(13, 19, "S2")
    return c


def _build_seated_right_head(expr: str) -> PixelCanvas:
    c = PixelCanvas(28, 40)
    c.ellipse(13.8, 12.6, 6.2, 5.8, "S2")
    c.rect(9, 8, 10, 9, "S2"); c.rect(10, 9, 6, 4, "S1"); c.hline(10, 18, 18, "S3")
    c.px(20, 13, "S2"); c.px(15, 15, "SB")
    if expr == "blink":
        c.hline(16, 18, 13, "K"); c.px(19, 16, "o")
    elif expr == "happy":
        c.px(16, 13, "K"); c.px(17, 12, "K"); c.px(18, 13, "K")
        c.rect(18, 15, 2, 2, "o")
    elif expr == "weary":
        c.hline(16, 18, 12, "S3"); c.hline(16, 18, 13, "K")
        c.px(18, 16, "o"); c.px(19, 17, "o")
    elif expr == "focused":
        c.rect(16, 13, 2, 2, "K"); c.px(16, 13, "w"); c.px(19, 16, "o")
    elif expr == "glance":
        c.rect(17, 11, 2, 3, "K"); c.px(17, 11, "w"); c.px(19, 16, "o")
    else:
        c.rect(16, 12, 2, 3, "K"); c.px(16, 12, "w"); c.px(19, 16, "o")
    return c


def _build_side_arms() -> dict[str, dict[str, object]]:
    arms: dict[str, PixelCanvas] = {}

    # idle / resting
    a = PixelCanvas(28, 40)
    a.rect(11, 22, 4, 6, "C1"); a.rect(14, 26, 6, 3, "C2"); a.hline(14, 19, 28, "C3")
    a.rect(20, 26, 3, 3, "S2"); a.px(20, 26, "S1")
    arms["idle0"] = a

    a = PixelCanvas(28, 40)
    a.rect(11, 23, 4, 5, "C1"); a.rect(14, 27, 6, 2, "C2"); a.rect(20, 27, 3, 2, "S2")
    arms["idle1"] = a

    # typing frames (alternating hands on keyboard!)
    a = PixelCanvas(28, 40)
    a.rect(11, 22, 5, 4, "C1"); a.rect(15, 24, 7, 3, "C2"); a.hline(15, 21, 26, "C3")
    a.rect(22, 24, 3, 3, "S2"); a.px(22, 24, "S1")
    arms["type0"] = a

    a = PixelCanvas(28, 40)
    a.rect(11, 22, 5, 4, "C1"); a.rect(15, 23, 7, 3, "C2"); a.hline(15, 21, 25, "C3")
    a.rect(22, 23, 3, 2, "S2"); a.px(24, 25, "S3")
    arms["type1"] = a

    a = PixelCanvas(28, 40)
    a.rect(11, 22, 5, 4, "C1"); a.rect(15, 25, 7, 3, "C2"); a.hline(15, 21, 27, "C3")
    a.rect(22, 25, 3, 2, "S2"); a.px(23, 24, "S1")
    arms["type2"] = a

    # thinking (hand thoughtfully cradling chin without blocking nose/eyes!)
    a = PixelCanvas(28, 40)
    a.rect(11, 22, 5, 5, "C1"); a.rect(15, 23, 4, 4, "C2")
    a.rect(17, 19, 3, 5, "C2"); a.vline(19, 19, 23, "C3")
    a.rect(17, 17, 3, 3, "S2"); a.px(18, 17, "S1")
    arms["think0"] = a

    a = PixelCanvas(28, 40)
    a.rect(10, 22, 5, 5, "C1"); a.rect(14, 23, 4, 4, "C2")
    a.rect(16, 19, 3, 5, "C2"); a.vline(18, 19, 23, "C3")
    a.rect(16, 17, 3, 3, "S2"); a.px(17, 17, "S1")
    arms["think1"] = a

    # waiting (relaxed folded arms on chest/lap)
    a = PixelCanvas(28, 40)
    a.rect(9, 22, 5, 6, "C1"); a.rect(12, 24, 7, 3, "C2"); a.hline(12, 18, 26, "C3")
    a.rect(17, 24, 3, 3, "S2"); a.px(17, 24, "S1")
    arms["wait0"] = a

    # raise-hand (crisp air gap from cap brim x<=21; raised forearm at x=24..26!)
    a = PixelCanvas(28, 40)
    a.rect(12, 22, 5, 4, "C1"); a.rect(16, 21, 7, 3, "C2")
    a.rect(24, 11, 3, 12, "C2"); a.vline(26, 11, 22, "C3"); a.rect(23, 20, 2, 3, "C2")
    a.rect(24, 6, 3, 5, "S2"); a.px(24, 6, "S1"); a.px(25, 5, "S1"); a.px(26, 6, "S2")
    arms["raise0"] = a

    a = PixelCanvas(28, 40)
    a.rect(12, 22, 5, 4, "C1"); a.rect(16, 21, 7, 3, "C2")
    a.rect(24, 11, 3, 12, "C2"); a.vline(26, 11, 22, "C3"); a.rect(23, 20, 2, 3, "C2")
    a.rect(23, 6, 4, 4, "S2"); a.px(23, 5, "S1"); a.px(25, 5, "S1"); a.px(26, 6, "S1")
    arms["raise1"] = a

    # reading (holding crisp cream document/folder!)
    a = PixelCanvas(28, 40)
    a.rect(11, 22, 5, 5, "C1"); a.rect(15, 24, 5, 3, "C2")
    a.rect(20, 17, 6, 9, "cCrm1"); a.box(20, 17, 6, 9, "cCrm4", "cCrm1")
    a.hline(21, 24, 19, "ch2"); a.hline(21, 23, 21, "cBlu2"); a.hline(21, 24, 23, "ch2")
    a.rect(19, 23, 3, 3, "S2"); a.px(19, 23, "S1")
    arms["read0"] = a

    a = PixelCanvas(28, 40)
    a.rect(11, 22, 5, 5, "C1"); a.rect(15, 24, 5, 3, "C2")
    a.rect(20, 18, 6, 9, "cCrm1"); a.box(20, 18, 6, 9, "cCrm4", "cCrm1")
    a.hline(21, 24, 20, "ch2"); a.hline(21, 24, 22, "cBlu2"); a.hline(21, 23, 24, "ch2")
    a.rect(19, 24, 3, 3, "S2"); a.px(19, 24, "S1")
    arms["read1"] = a

    # cheer (both arms raised cleanly with crisp air gap between far & near arms!)
    a = PixelCanvas(28, 40)
    a.rect(19, 13, 3, 8, "C3"); a.rect(19, 10, 3, 3, "S3")  # far raised arm
    a.rect(11, 21, 5, 4, "C1"); a.rect(15, 20, 9, 3, "C2")
    a.rect(24, 11, 3, 11, "C2"); a.vline(26, 11, 21, "C3")
    a.rect(24, 7, 3, 4, "S2"); a.px(24, 6, "S1"); a.px(26, 6, "S1")
    arms["cheer0"] = a

    a = PixelCanvas(28, 40)
    a.rect(19, 12, 3, 8, "C3"); a.rect(19, 8, 3, 4, "S3")
    a.rect(11, 20, 5, 4, "C1"); a.rect(15, 19, 9, 3, "C2")
    a.rect(24, 10, 3, 11, "C2"); a.vline(26, 10, 20, "C3")
    a.rect(24, 6, 3, 4, "S2"); a.px(24, 5, "S1"); a.px(26, 5, "S1")
    a.px(21, 4, "gold1"); a.px(26, 3, "gold1")
    arms["cheer1"] = a

    # slump (heavy drooped arms flat on desk)
    a = PixelCanvas(28, 40)
    a.rect(11, 24, 5, 5, "C1"); a.rect(15, 27, 8, 3, "C2"); a.hline(15, 22, 29, "C3")
    a.rect(23, 27, 3, 3, "S2")
    arms["slump0"] = a

    # stopped (hands neatly pulled back upright off keyboard)
    a = PixelCanvas(28, 40)
    a.rect(10, 22, 4, 7, "C1"); a.rect(12, 27, 4, 3, "C2"); a.rect(15, 27, 3, 3, "S2")
    arms["stop0"] = a

    return {k: v.encode() for k, v in arms.items()}


def _build_front_arms() -> dict[str, dict[str, object]]:
    arms: dict[str, PixelCanvas] = {}

    a = PixelCanvas(32, 40)
    a.rect(9, 35, 3, 3, "S2"); a.rect(20, 35, 3, 3, "S2")
    arms["idle0"] = a

    a = PixelCanvas(32, 40)
    a.rect(9, 36, 3, 2, "S2"); a.rect(20, 36, 3, 2, "S2")
    arms["idle1"] = a

    a = PixelCanvas(32, 40)
    a.rect(7, 32, 5, 5, "C1"); a.rect(20, 32, 5, 5, "C3")
    a.rect(11, 35, 3, 3, "S2"); a.px(11, 35, "S1")
    a.rect(18, 35, 3, 3, "S2"); a.px(18, 35, "S1")
    arms["type0"] = a

    a = PixelCanvas(32, 40)
    a.rect(7, 32, 5, 5, "C1"); a.rect(20, 32, 5, 5, "C3")
    a.rect(11, 34, 3, 3, "S2"); a.px(11, 34, "S1")
    a.rect(18, 36, 3, 2, "S2")
    arms["type1"] = a

    a = PixelCanvas(32, 40)
    a.rect(7, 32, 5, 5, "C1"); a.rect(20, 32, 5, 5, "C3")
    a.rect(11, 36, 3, 2, "S2")
    a.rect(18, 34, 3, 3, "S2"); a.px(18, 34, "S1")
    arms["type2"] = a

    # thinking: right hand up to chin
    a = PixelCanvas(32, 40)
    a.rect(19, 25, 5, 9, "C3"); a.rect(16, 22, 4, 4, "S2"); a.px(17, 22, "S1")
    a.rect(9, 35, 3, 3, "S2")
    arms["think0"] = a

    # waiting: hands folded calmly in front
    a = PixelCanvas(32, 40)
    a.rect(8, 32, 6, 5, "C1"); a.rect(18, 32, 6, 5, "C3")
    a.rect(13, 34, 6, 3, "S2"); a.hline(14, 17, 34, "S1")
    arms["wait0"] = a

    # raise-hand (right arm raised cleanly clear of head/brim!)
    a = PixelCanvas(32, 40)
    a.rect(26, 17, 4, 15, "C2"); a.vline(29, 17, 31, "C3")
    a.rect(26, 12, 4, 5, "S2"); a.px(27, 11, "S1"); a.px(29, 12, "S2")
    a.rect(11, 35, 3, 3, "S2")
    arms["raise0"] = a

    a = PixelCanvas(32, 40)
    a.rect(26, 17, 4, 15, "C2"); a.vline(29, 17, 31, "C3")
    a.rect(25, 11, 5, 5, "S2"); a.px(26, 11, "S1"); a.px(28, 10, "S1")
    a.rect(11, 35, 3, 3, "S2")
    arms["raise1"] = a

    # reading: holding cream folder open in front of torso
    a = PixelCanvas(32, 40)
    a.box(10, 27, 12, 9, "cCrm4", "cCrm1"); a.vline(16, 28, 35, "cCrm3")
    a.hline(12, 14, 30, "ch2"); a.hline(18, 20, 30, "cBlu2"); a.hline(12, 14, 32, "ch2")
    a.rect(8, 31, 3, 3, "S2"); a.rect(21, 31, 3, 3, "S2")
    arms["read0"] = a

    # cheer: both arms raised joyfully!
    a = PixelCanvas(32, 40)
    a.rect(2, 18, 4, 14, "C1"); a.rect(2, 13, 4, 5, "S2"); a.px(3, 12, "S1")
    a.rect(26, 18, 4, 14, "C2"); a.rect(26, 13, 4, 5, "S2"); a.px(27, 12, "S1")
    arms["cheer0"] = a

    a = PixelCanvas(32, 40)
    a.rect(2, 16, 4, 15, "C1"); a.rect(2, 11, 4, 5, "S2"); a.px(3, 10, "S1")
    a.rect(26, 16, 4, 15, "C2"); a.rect(26, 11, 4, 5, "S2"); a.px(27, 10, "S1")
    a.px(5, 8, "gold1"); a.px(27, 8, "gold1")
    arms["cheer1"] = a

    # slump
    a = PixelCanvas(32, 40)
    a.rect(7, 34, 6, 4, "C1"); a.rect(19, 34, 6, 4, "C3")
    a.rect(12, 36, 3, 2, "S2"); a.rect(17, 36, 3, 2, "S2")
    arms["slump0"] = a

    # stopped
    a = PixelCanvas(32, 40)
    a.rect(8, 34, 3, 3, "S2"); a.rect(21, 34, 3, 3, "S2")
    arms["stop0"] = a

    return {k: v.encode() for k, v in arms.items()}


POSE_SPECS: dict[str, dict[str, object]] = {
    "idle": {
        "frames": [
            {"sideDx": 0, "sideDy": 0, "frontDx": 0, "frontDy": 0, "expr": "normal", "sideArm": "idle0", "frontArm": "idle0"},
            {"sideDx": 0, "sideDy": 0, "frontDx": 0, "frontDy": 0, "expr": "normal", "sideArm": "idle1", "frontArm": "idle1"},
            {"sideDx": 0, "sideDy": 0, "frontDx": 0, "frontDy": 0, "expr": "blink", "sideArm": "idle0", "frontArm": "idle0"},
            {"sideDx": 0, "sideDy": 1, "frontDx": 0, "frontDy": 1, "expr": "normal", "sideArm": "idle1", "frontArm": "idle1"},
        ]
    },
    "typing": {
        "frames": [
            {"sideDx": 0, "sideDy": 0, "frontDx": 0, "frontDy": 0, "expr": "focused", "sideArm": "type0", "frontArm": "type0"},
            {"sideDx": 0, "sideDy": 0, "frontDx": 0, "frontDy": 0, "expr": "focused", "sideArm": "type1", "frontArm": "type1"},
            {"sideDx": 0, "sideDy": 1, "frontDx": 0, "frontDy": 1, "expr": "focused", "sideArm": "type2", "frontArm": "type2"},
            {"sideDx": 0, "sideDy": 0, "frontDx": 0, "frontDy": 0, "expr": "focused", "sideArm": "type1", "frontArm": "type1"},
        ]
    },
    "thinking": {
        "frames": [
            {"sideDx": 0, "sideDy": 0, "frontDx": 0, "frontDy": 0, "expr": "glance", "sideArm": "think0", "frontArm": "think0"},
            {"sideDx": -1, "sideDy": 0, "frontDx": 0, "frontDy": 1, "expr": "glance", "sideArm": "think1", "frontArm": "think0"},
        ]
    },
    "waiting": {
        "frames": [
            {"sideDx": -1, "sideDy": 0, "frontDx": 0, "frontDy": 0, "expr": "normal", "sideArm": "wait0", "frontArm": "wait0"},
            {"sideDx": -1, "sideDy": 1, "frontDx": 0, "frontDy": 1, "expr": "blink", "sideArm": "wait0", "frontArm": "wait0"},
        ]
    },
    "raise-hand": {
        "frames": [
            {"sideDx": 0, "sideDy": 0, "frontDx": 0, "frontDy": 0, "expr": "normal", "sideArm": "raise0", "frontArm": "raise0"},
            {"sideDx": 0, "sideDy": 0, "frontDx": 0, "frontDy": 0, "expr": "normal", "sideArm": "raise1", "frontArm": "raise1"},
        ]
    },
    "reading": {
        "frames": [
            {"sideDx": 0, "sideDy": 0, "frontDx": 0, "frontDy": 0, "expr": "focused", "sideArm": "read0", "frontArm": "read0"},
            {"sideDx": 0, "sideDy": 1, "frontDx": 0, "frontDy": 1, "expr": "glance", "sideArm": "read1", "frontArm": "read0"},
        ]
    },
    "cheer": {
        "frames": [
            {"sideDx": 0, "sideDy": 0, "frontDx": 0, "frontDy": 0, "expr": "happy", "sideArm": "cheer0", "frontArm": "cheer0"},
            {"sideDx": 0, "sideDy": 0, "frontDx": 0, "frontDy": 0, "expr": "happy", "sideArm": "cheer1", "frontArm": "cheer1"},
            {"sideDx": 0, "sideDy": 1, "frontDx": 0, "frontDy": 1, "expr": "happy", "sideArm": "cheer0", "frontArm": "cheer0"},
        ]
    },
    "slump": {
        "frames": [
            {"sideDx": 1, "sideDy": 2, "frontDx": 0, "frontDy": 2, "expr": "weary", "sideArm": "slump0", "frontArm": "slump0"},
            {"sideDx": 1, "sideDy": 3, "frontDx": 0, "frontDy": 3, "expr": "weary", "sideArm": "slump0", "frontArm": "slump0"},
        ]
    },
    "stopped": {
        "frames": [
            {"sideDx": 0, "sideDy": 0, "frontDx": 0, "frontDy": 0, "expr": "normal", "sideArm": "stop0", "frontArm": "stop0"},
        ]
    },
    "away": {
        "frames": [
            {"sideDx": 0, "sideDy": 0, "frontDx": 0, "frontDy": 0, "expr": "blink", "sideArm": "idle0", "frontArm": "idle0"},
            {"sideDx": 0, "sideDy": 1, "frontDx": 0, "frontDy": 1, "expr": "blink", "sideArm": "idle1", "frontArm": "idle1"},
        ]
    },
}


# ---------------------------------------------------------------------------
# 5. ALL 9 STATUS BUBBLES (16x16, animated frames, ZERO text letters!)
# ---------------------------------------------------------------------------

def _bubble_base(fill_hi: str, fill_mid: str, fill_lo: str, thought_tail: bool = False) -> PixelCanvas:
    c = PixelCanvas(16, 16)
    c.rounded_rect(1, 1, 14, 11, fill_mid, "O")
    c.hline(3, 12, 2, fill_hi); c.hline(3, 12, 10, fill_lo)
    c.vline(2, 3, 9, fill_hi); c.vline(13, 3, 9, fill_lo)
    if thought_tail:
        c.box(5, 11, 3, 3, "O", fill_mid)
        c.px(4, 14, "O"); c.px(5, 14, fill_mid)
    else:
        c.rect(5, 11, 4, 2, fill_mid); c.px(5, 13, fill_lo); c.px(6, 13, fill_mid)
        c.px(4, 12, "O"); c.px(4, 13, "O"); c.px(5, 14, "O")
        c.px(6, 14, "O"); c.px(7, 13, "O"); c.px(8, 12, "O")
    return c


def build_bubbles() -> dict[str, list[dict[str, object]]]:
    out: dict[str, list[dict[str, object]]] = {}

    # 1. question (yellow ?)
    q = _bubble_base("by1", "by2", "by3")
    q.stamp_ascii(5, 3, [".###.", "##.##", "...##", "..##.", "..##.", ".....", "..##."], {"#": "O"})
    out["question"] = [q.encode()]

    # 2. alert (coral-red !, 2-frame pulse)
    a0 = _bubble_base("br1", "br2", "br2")
    a0.stamp_ascii(6, 3, [".##.", ".##.", ".##.", ".##.", "....", ".##."], {"#": "w"})
    a1 = _bubble_base("by1", "br1", "br2")
    a1.stamp_ascii(6, 3, [".##.", ".##.", ".##.", ".##.", "....", ".##."], {"#": "w"})
    out["alert"] = [a0.encode(), a1.encode()]

    # 3. check (green checkmark)
    ch = _bubble_base("bg1", "bg2", "bg2")
    ch.stamp_ascii(4, 4, [".....##", "....##.", "##.##..", ".###...", "..#...."], {"#": "w"})
    out["check"] = [ch.encode()]

    # 4. hourglass (2 frames: crisp X-shaped glass frame + top sand -> dripping bottom sand!)
    hg0 = _bubble_base("wl1", "wl2", "wl3")
    hg0.hline(5, 10, 3, "wn3"); hg0.hline(5, 10, 9, "wn3")
    hg0.vline(5, 4, 5, "O"); hg0.vline(10, 4, 5, "O")
    hg0.px(6, 5, "O"); hg0.px(9, 5, "O"); hg0.px(7, 6, "O"); hg0.px(8, 6, "O")
    hg0.px(6, 7, "O"); hg0.px(9, 7, "O"); hg0.vline(5, 7, 8, "O"); hg0.vline(10, 7, 8, "O")
    hg0.rect(6, 4, 4, 1, "by2"); hg0.hline(7, 8, 5, "by3")
    hg0.hline(7, 8, 7, "gl1"); hg0.hline(6, 9, 8, "by3")

    hg1 = _bubble_base("wl1", "wl2", "wl3")
    hg1.hline(5, 10, 3, "wn3"); hg1.hline(5, 10, 9, "wn3")
    hg1.vline(5, 4, 5, "O"); hg1.vline(10, 4, 5, "O")
    hg1.px(6, 5, "O"); hg1.px(9, 5, "O"); hg1.px(7, 6, "by2"); hg1.px(8, 6, "O")
    hg1.px(6, 7, "O"); hg1.px(9, 7, "O"); hg1.vline(5, 7, 8, "O"); hg1.vline(10, 7, 8, "O")
    hg1.rect(6, 4, 4, 1, "gl1"); hg1.hline(7, 8, 5, "by2")
    hg1.hline(7, 8, 7, "by1"); hg1.hline(6, 9, 8, "by2")
    out["hourglass"] = [hg0.encode(), hg1.encode()]

    # 5. thought (3-frame animated ellipsis dots!)
    th_frames = []
    for active in (0, 1, 2):
        th = _bubble_base("w", "wl1", "wl3", thought_tail=True)
        for idx, dx in enumerate((4, 7, 10)):
            dy = 5 if idx == active else 6
            col = "cR2" if idx == active else "O"
            th.rect(dx, dy, 2, 2, col)
        th_frames.append(th.encode())
    out["thought"] = th_frames

    # 6. stop (grey octagon/square)
    st = _bubble_base("g", "G", "ch1")
    st.rect(6, 4, 4, 4, "O"); st.rect(7, 5, 2, 2, "ch3")
    out["stop"] = [st.encode()]

    # 7. sleep (crescent moon + twinkling pixel dots — ZERO text letters!)
    sl0 = _bubble_base("bb1", "bb2", "bb2")
    sl0.stamp_ascii(4, 3, ["..###", ".##..", "##...", ".##..", "..###"], {"#": "by1"})
    sl0.px(10, 4, "w"); sl0.px(11, 7, "by1"); sl0.px(9, 8, "w")
    sl1 = _bubble_base("bb1", "bb2", "bb2")
    sl1.stamp_ascii(4, 3, ["..###", ".##..", "##...", ".##..", "..###"], {"#": "by1"})
    sl1.px(11, 3, "by1"); sl1.px(10, 6, "w"); sl1.px(12, 8, "w")
    out["sleep"] = [sl0.encode(), sl1.encode()]

    # 8. letter (sealed cream envelope + tiny purple wax seal!)
    lt = _bubble_base("w", "wl1", "wl3")
    lt.box(3, 3, 10, 7, "O", "w")
    lt.px(4, 4, "O"); lt.px(11, 4, "O"); lt.px(5, 5, "O"); lt.px(10, 5, "O")
    lt.px(6, 6, "O"); lt.px(9, 6, "O"); lt.rect(7, 6, 2, 2, "cR2")
    out["letter"] = [lt.encode()]

    # 9. file (crisp document sheet with folded corner + pixel lines)
    fl = _bubble_base("w", "wl1", "wl3")
    fl.box(4, 2, 8, 8, "O", "w")
    fl.rect(9, 3, 2, 2, "wl3"); fl.px(9, 3, "O"); fl.px(10, 4, "O")
    fl.hline(6, 8, 5, "ch2"); fl.hline(6, 9, 7, "cBlu2")
    out["file"] = [fl.encode()]

    return out


# ---------------------------------------------------------------------------
# 6. SILHOUETTE UNIQUENESS & MARGIN SELF-CHECK
# ---------------------------------------------------------------------------

def _verify_all_32(
    portrait_bases: dict[str, PixelCanvas],
    bust_bases: dict[str, PixelCanvas],
    hair_portrait: dict[str, PixelCanvas],
    hair_bust: dict[str, PixelCanvas],
) -> None:
    masks: dict[str, set[tuple[int, int]]] = {}
    for entry in ROSTER_SPECS:
        cid = str(entry["id"])
        hs = str(entry["hairStyle"])
        ts = str(entry["torsoStyle"])
        # Check portrait margins (>=2px top/left/right after 1px outline)
        p = portrait_bases[ts].clone()
        p.blit(hair_portrait[hs], 0, 0)
        p.auto_outline("O")
        xs = [x for y in range(32) for x in range(32) if p.grid[y][x] != "."]
        ys = [y for y in range(32) for x in range(32) if p.grid[y][x] != "."]
        assert min(ys) >= 2, f"{cid} portrait top margin < 2px (min y={min(ys)})"
        assert min(xs) >= 2 and max(xs) <= 29, f"{cid} portrait side margin < 2px (x={min(xs)}..{max(xs)})"
        # Store head-region silhouette mask (y < 23) for shape uniqueness check!
        masks[cid] = {(x, y) for y in range(23) for x in range(32) if p.grid[y][x] != "."}

        # Check bust margins (>=2px top/left/right after 1px outline)
        b = bust_bases[ts].clone()
        b.blit(hair_bust[hs], 0, 0)
        b.auto_outline("O")
        bxs = [x for y in range(48) for x in range(48) if b.grid[y][x] != "."]
        bys = [y for y in range(48) for x in range(48) if b.grid[y][x] != "."]
        assert min(bys) >= 2, f"{cid} bust top margin < 2px (min y={min(bys)})"
        assert min(bxs) >= 2 and max(bxs) <= 45, f"{cid} bust side margin < 2px (x={min(bxs)}..{max(bxs)})"

    pairs: list[tuple[int, str, str]] = []
    ids = list(ALL_32_IDS)
    for i in range(len(ids)):
        for j in range(i + 1, len(ids)):
            diff = len(masks[ids[i]].symmetric_difference(masks[ids[j]]))
            pairs.append((diff, ids[i], ids[j]))
    pairs.sort()
    min_diff, ca, cb = pairs[0]
    top5 = ", ".join(f"{a}/{b}:{d}px" for d, a, b in pairs[:5])
    print(f"Silhouette closest pairs (head y<23): {top5}")
    assert min_diff >= 10, f"Silhouette collision between ({ca}, {cb}): only {min_diff}px difference!"
    print(f"Silhouette check PASS: 32 unique heads, min symmetric diff = {min_diff}px ({ca} vs {cb})")


# ---------------------------------------------------------------------------
# 7. MAIN GENERATOR
# ---------------------------------------------------------------------------

def generate_all(root: Path) -> None:
    out_dir = root / "src/renderer/src/assets/pixel-tower"
    out_dir.mkdir(parents=True, exist_ok=True)
    export_palette_json(out_dir / "palette.json")

    icon_bases = {ts: _build_icon_base(ts) for ts in TORSO_STYLES}
    portrait_bases = {ts: _build_portrait_base(ts) for ts in TORSO_STYLES}
    bust_bases = {ts: _build_bust_base(ts) for ts in TORSO_STYLES}
    seated_right_torsos = {ts: _build_seated_right_torso(ts) for ts in TORSO_STYLES}
    seated_front_torsos = {ts: _build_seated_front_torso(ts) for ts in TORSO_STYLES}
    seated_right_heads = {ex: _build_seated_right_head(ex) for ex in FACE_EXPRS}
    seated_front_heads = {ex: _build_seated_front_head(ex) for ex in FACE_EXPRS}

    hair_styles = [str(e["hairStyle"]) for e in ROSTER_SPECS]
    hair_icon: dict[str, PixelCanvas] = {}
    hair_portrait: dict[str, PixelCanvas] = {}
    hair_bust: dict[str, PixelCanvas] = {}
    hair_seated_right: dict[str, PixelCanvas] = {}
    for hs in hair_styles:
        ic = PixelCanvas(16, 16); paint_icon_hair(hs, ic); hair_icon[hs] = ic
        pt = PixelCanvas(32, 32); paint_portrait_hair(hs, pt, y=1); hair_portrait[hs] = pt
        bs = PixelCanvas(48, 48); paint_bust_hair(hs, bs, y=2); hair_bust[hs] = bs
        sr = PixelCanvas(28, 40); paint_seated_side_hair(hs, sr); hair_seated_right[hs] = sr

    _verify_all_32(portrait_bases, bust_bases, hair_portrait, hair_bust)

    parts_payload = {
        "artVersion": ART_VERSION,
        "sizes": {
            "icon": 16,
            "portrait": 32,
            "bust": 48,
            "seatedSide": {"width": 28, "height": 40},
            "seatedFront": {"width": 32, "height": 40},
            "bubble": 16,
        },
        "iconBases": {k: v.encode() for k, v in icon_bases.items()},
        "portraitBases": {k: v.encode() for k, v in portrait_bases.items()},
        "bustBases": {k: v.encode() for k, v in bust_bases.items()},
        "seatedRightTorsos": {k: v.encode() for k, v in seated_right_torsos.items()},
        "seatedFrontTorsos": {k: v.encode() for k, v in seated_front_torsos.items()},
        "seatedRightHeads": {k: v.encode() for k, v in seated_right_heads.items()},
        "seatedFrontHeads": {k: v.encode() for k, v in seated_front_heads.items()},
        "hair": {
            "icon": {k: v.encode() for k, v in hair_icon.items()},
            "portrait": {k: v.encode() for k, v in hair_portrait.items()},
            "bust": {k: v.encode() for k, v in hair_bust.items()},
            "seatedRight": {k: v.encode() for k, v in hair_seated_right.items()},
        },
        "sideArms": _build_side_arms(),
        "frontArms": _build_front_arms(),
        "poses": POSE_SPECS,
    }

    roster_entries = {
        str(e["id"]): {
            "hairStyle": e["hairStyle"],
            "torsoStyle": e["torsoStyle"],
            "legacy": e["legacy"],
            "designed": e["designed"],
            "colors": e["colors"],
        }
        for e in ROSTER_SPECS
    }
    roster_payload = {
        "artVersion": ART_VERSION,
        "legacyIds": list(LEGACY_MASCOT_IDS),
        "newIds": list(NEW_MASCOT_IDS),
        "allIds": list(ALL_32_IDS),
        "roster": roster_entries,
    }

    outfits_payload = {
        "artVersion": ART_VERSION,
        "outfits": build_all_outfits(),
    }

    bubbles_payload = {
        "artVersion": ART_VERSION,
        "size": 16,
        "bubbles": build_bubbles(),
    }

    files = {
        "people-parts.json": json.dumps(parts_payload, separators=(",", ":")) + "\n",
        "people-outfits.json": json.dumps(outfits_payload, separators=(",", ":")) + "\n",
        "people-roster.json": json.dumps(roster_payload, indent=2) + "\n",
        "bubbles.json": json.dumps(bubbles_payload, separators=(",", ":")) + "\n",
    }
    total_raw = 0
    total_gz = 0
    for name, text in files.items():
        p = out_dir / name
        p.write_text(text, encoding="utf-8")
        raw = len(text.encode("utf-8"))
        gz = len(gzip.compress(text.encode("utf-8")))
        total_raw += raw
        total_gz += gz
        print(f"  {name:22s}: {raw:7,d} B raw | {gz:6,d} B gzip")
    print(f"  TOTAL people+bubbles  : {total_raw:7,d} B raw | {total_gz:6,d} B gzip")


if __name__ == "__main__":
    generate_all(Path(__file__).resolve().parents[3])
