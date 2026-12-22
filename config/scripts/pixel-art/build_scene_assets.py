"""Authoring script for Living Pixel Tower furniture, props, and floor layouts (Round 2 refined).

Refinements in Round 2:
  - Hand-sculpted pointed botanical fronds & arching stems for monstera, houseplants, ivy, and bushes
  - Plush rounded 3/4 dusty-teal sofas with angled cushions & soft-creased mustard throw pillows
  - Gently angled executive dual monitors with perspective bevel & multi-pane code highlights
  - Added compact walnut filing cabinet on 2F (per spec-v1 §4)
  - Richer sleeping orange tabby cat with distinct stripes, cute ears, curled tail, and braided rug
  - Refined easel whiteboard with warm paper surface & crisp marker tray
"""

from __future__ import annotations

import json
import math
from pathlib import Path

from pixel_canvas import PixelCanvas
from scene_variants import build_m3_variant_sprites


def _draw_leaf(
    c: PixelCanvas,
    x0: float,
    y0: float,
    angle_deg: float,
    length: float,
    width: float,
    notch: bool = False,
) -> None:
    """Paint a sculpted pointed botanical leaf with 3-tone shading and central vein."""
    rad = math.radians(angle_deg)
    ca, sa = math.cos(rad), math.sin(rad)
    px_per = (-sa, ca)
    steps = max(4, int(length * 2.2))
    for i in range(steps + 1):
        t = i / steps
        # Pointed botanical profile: tapers gently at stem, fullest at 40%, crisp tip at 100%
        profile = math.sin(math.pi * (t ** 0.78))
        half_w = width * profile
        cx = x0 + ca * (t * length)
        cy = y0 + sa * (t * length)
        w_steps = max(1, int(half_w * 2.2))
        for j in range(-w_steps, w_steps + 1):
            frac = j / max(1, w_steps)
            if notch and abs(t - 0.45) < 0.08 and abs(frac) > 0.55:
                continue
            if notch and abs(t - 0.70) < 0.07 and abs(frac) > 0.50:
                continue
            lx = int(round(cx + px_per[0] * frac * half_w))
            ly = int(round(cy + px_per[1] * frac * half_w))
            if abs(frac) < 0.16 and t < 0.82:
                tok = "lf4"
            elif frac < -0.15 or t > 0.62:
                tok = "lf1" if (frac < -0.35 and t > 0.35) else "lf2"
            else:
                tok = "lf3" if frac > 0.38 else "lf2"
            c.px(lx, ly, tok)


def build_desk_1f() -> PixelCanvas:
    """52x24 front-elevated 3/4 honey-oak office desk (sleek 24px height for crisp plate zone clearance)."""
    c = PixelCanvas(52, 24)
    # Warm sunlit honey-oak tabletop
    c.rect(2, 2, 48, 7, "dk2")
    c.hline(3, 48, 2, "dk1")
    c.hline(3, 48, 3, "dk1")
    c.hline(2, 49, 8, "dk3")
    c.hline(2, 49, 9, "dk4")
    c.hline(7, 17, 5, "dk1")
    c.hline(26, 38, 6, "dk3")
    # Modesty apron
    c.rect(5, 10, 42, 4, "dk3")
    c.hline(6, 45, 10, "dk4")
    c.hline(6, 45, 13, "dk4")
    # Sturdy tapered legs + back depth legs (bottom fill y=22, outline y=23)
    c.rect(3, 10, 4, 13, "dk3")
    c.vline(3, 10, 22, "dk2")
    c.vline(6, 10, 22, "dk4")
    c.rect(45, 10, 4, 13, "dk3")
    c.vline(45, 10, 22, "dk2")
    c.vline(48, 10, 22, "dk4")
    c.rect(9, 14, 3, 6, "dk5")
    c.rect(40, 14, 3, 6, "dk5")
    # Right side pedestal drawers with subtle wood pulls
    c.rect(35, 10, 10, 10, "dk3")
    c.box(36, 11, 8, 4, "dk4", "dk2")
    c.hline(39, 41, 13, "dk5")
    c.box(36, 16, 8, 4, "dk4", "dk2")
    c.hline(39, 41, 18, "dk5")
    c.auto_outline("O")
    return c


def build_chair_side_right() -> PixelCanvas:
    c = PixelCanvas(24, 34)
    c.rect(3, 5, 5, 15, "ch2")
    c.vline(3, 6, 18, "ch1")
    c.vline(7, 6, 19, "ch3")
    c.hline(4, 7, 4, "ch1")
    c.rect(4, 13, 3, 4, "ch3")
    c.rect(5, 20, 3, 4, "ch3")
    c.rect(6, 21, 13, 4, "ch2")
    c.hline(7, 18, 21, "ch1")
    c.hline(6, 18, 24, "ch3")
    c.rect(7, 17, 10, 2, "ch1")
    c.rect(10, 19, 2, 3, "ch3")
    c.rect(11, 25, 3, 5, "ch3")
    c.vline(11, 25, 29, "ch2")
    c.hline(5, 19, 30, "ch3")
    c.hline(6, 18, 29, "ch2")
    c.rect(4, 31, 3, 2, "ch4")
    c.rect(11, 31, 3, 2, "ch4")
    c.rect(18, 31, 3, 2, "ch4")
    c.auto_outline("O")
    return c


def build_chair_back() -> PixelCanvas:
    c = PixelCanvas(22, 34)
    c.rect(4, 3, 14, 17, "ch2")
    c.hline(6, 15, 2, "ch1")
    c.hline(5, 16, 3, "ch1")
    c.rect(5, 4, 3, 14, "ch1")
    c.rect(14, 4, 4, 15, "ch3")
    c.hline(5, 16, 12, "ch3")
    c.hline(6, 15, 18, "ch3")
    c.rect(1, 15, 3, 5, "ch2")
    c.vline(1, 15, 19, "ch1")
    c.rect(18, 15, 3, 5, "ch3")
    c.rect(4, 20, 14, 4, "ch3")
    c.hline(5, 16, 20, "ch2")
    c.rect(9, 24, 4, 5, "ch3")
    c.vline(10, 24, 28, "ch2")
    c.hline(4, 17, 29, "ch3")
    c.hline(5, 16, 28, "ch2")
    c.rect(3, 30, 3, 2, "ch4")
    c.rect(9, 30, 4, 2, "ch4")
    c.rect(16, 30, 3, 2, "ch4")
    c.auto_outline("O")
    return c


def build_monitor(facing: str, screen_on: bool = True) -> PixelCanvas:
    c = PixelCanvas(22, 20)
    c.rect(7, 17, 8, 2, "ch3")
    c.hline(8, 13, 17, "ch2")
    c.rect(10, 14, 2, 4, "ch3")
    c.rect(2, 2, 18, 12, "ch3")
    c.hline(3, 18, 2, "ch1")
    c.vline(2, 2, 13, "ch2")
    c.hline(2, 19, 13, "ch4")
    c.rect(4, 4, 14, 8, "sc0" if screen_on else "scOff")
    if screen_on:
        c.hline(4, 17, 4, "sc1")
        c.hline(5, 11, 5, "scT")
        c.hline(6, 14, 7, "scA")
        c.hline(5, 10, 9, "scP")
        c.hline(12, 15, 9, "scG")
        c.hline(6, 13, 10, "scT")
        c.px(18, 12, "scG")
    c.auto_outline("O")
    return c.mirror_x() if facing == "right" else c


def build_keyboard() -> PixelCanvas:
    c = PixelCanvas(14, 5)
    c.rect(1, 1, 12, 3, "ch2")
    c.hline(2, 11, 1, "ch1")
    for x in range(2, 12, 2):
        c.px(x, 2, "g")
    c.hline(4, 9, 3, "ch3")
    c.auto_outline("O")
    return c


def build_mug() -> PixelCanvas:
    """8x9 cozy ceramic coffee mug with shaded rim, dark coffee, and visible C-handle."""
    c = PixelCanvas(8, 9)
    c.rect(1, 2, 5, 6, "w")
    c.vline(1, 2, 7, "w")
    c.vline(4, 3, 7, "wl1")
    c.vline(5, 2, 7, "g")
    c.hline(2, 4, 7, "g")
    # Dark coffee liquid inside open rim
    c.hline(2, 4, 2, "dk5")
    c.px(2, 2, "dk4")
    # Clear curved C-handle on right
    c.px(6, 3, "w")
    c.px(6, 4, "g")
    c.px(6, 5, "g")
    c.px(6, 6, "g")
    c.px(5, 4, "g")
    c.auto_outline("O")
    return c


def build_exec_mug() -> PixelCanvas:
    """10x10 executive white ceramic coffee mug with warm shading, dark coffee rim, and curved handle."""
    c = PixelCanvas(10, 10)
    # Ceramic mug body (x=1..6, y=2..8)
    c.rect(1, 2, 6, 7, "w")
    c.vline(1, 2, 8, "w")
    c.vline(2, 3, 8, "w")
    c.rect(4, 3, 2, 6, "wl1")
    c.vline(6, 2, 8, "g")
    c.hline(2, 5, 8, "g")
    # Oval rim + rich dark coffee top
    c.hline(2, 5, 2, "dk5")
    c.hline(2, 4, 3, "dk4")
    c.px(1, 2, "wl1")
    c.px(6, 2, "g")
    # Crisp C-shaped curved ceramic handle (x=7..8, y=3..7) with hollow hole inside!
    c.px(7, 3, "w")
    c.px(8, 4, "w")
    c.px(8, 5, "g")
    c.px(8, 6, "g")
    c.px(7, 7, "g")
    c.auto_outline("O")
    return c


def build_pen_cup() -> PixelCanvas:
    c = PixelCanvas(7, 10)
    c.rect(2, 4, 4, 5, "dk2")
    c.vline(5, 4, 8, "dk4")
    c.vline(2, 1, 3, "bkR")
    c.vline(4, 1, 3, "bkB")
    c.vline(5, 2, 3, "bkY")
    c.auto_outline("O")
    return c


def build_folders_purple() -> PixelCanvas:
    c = PixelCanvas(16, 10)
    c.rect(1, 5, 14, 4, "cR3")
    c.hline(2, 13, 5, "cR2")
    c.hline(2, 13, 7, "w")
    c.rect(2, 2, 13, 4, "cR2")
    c.hline(3, 13, 2, "cR1")
    c.hline(3, 13, 4, "w")
    c.auto_outline("O")
    return c


def build_exec_desk() -> PixelCanvas:
    """156x54 grand dark-walnut executive desk with ornate beveled panels & grain."""
    c = PixelCanvas(156, 54)
    c.rect(2, 2, 152, 11, "wn2")
    c.hline(3, 152, 2, "wn1")
    c.hline(3, 152, 3, "wn1")
    c.hline(3, 152, 4, "wn1")
    c.hline(2, 153, 11, "wn3")
    c.hline(2, 153, 12, "wn4")
    c.hline(2, 153, 13, "wn5")
    # Subtle wood grain streaks
    for gx, gw, gy in [(12, 28, 6), (54, 34, 7), (104, 32, 6), (26, 22, 9), (88, 28, 9)]:
        c.hline(gx, gx + gw, gy, "wn1" if gy == 6 else "wn3")
    # Front body
    c.rect(6, 14, 144, 37, "wn3")
    c.hline(6, 149, 14, "wn5")
    c.hline(6, 149, 15, "wn2")
    # Twin side pedestals + ceremonial center panel with subtle brass corner studs
    for px0, pw in [(10, 34), (48, 60), (112, 34)]:
        c.box(px0, 18, pw, 28, "wn4", "wn2")
        c.box(px0 + 3, 21, pw - 6, 22, "wn3", "wn3")
        c.hline(px0 + 4, px0 + pw - 5, 21, "wn1")
        c.vline(px0 + 3, 21, 41, "wn1")
        c.hline(px0 + 4, px0 + pw - 5, 42, "wn4")
        c.vline(px0 + pw - 4, 22, 42, "wn4")
    # Subtle decorative brass drawer pulls on outer pedestals
    c.hline(24, 30, 25, "brs2")
    c.hline(25, 29, 24, "brs1")
    c.hline(126, 132, 25, "brs2")
    c.hline(127, 131, 24, "brs1")
    # Bottom baseboard plinth
    c.rect(4, 47, 148, 5, "wn4")
    c.hline(5, 150, 47, "wn2")
    c.hline(5, 150, 51, "wn5")
    c.auto_outline("O")
    return c


def build_exec_chair() -> PixelCanvas:
    c = PixelCanvas(38, 40)
    c.rect(6, 3, 26, 32, "lt2")
    c.hline(9, 28, 2, "lt1")
    c.hline(8, 29, 3, "lt1")
    c.rect(7, 4, 4, 28, "lt1")
    c.rect(27, 4, 5, 29, "lt3")
    for ty in (10, 18, 26):
        c.hline(10, 27, ty, "lt3")
        c.px(14, ty, "lt4")
        c.px(23, ty, "lt4")
        c.px(14, ty - 1, "lt1")
        c.px(23, ty - 1, "lt1")
    c.rect(2, 22, 5, 12, "lt3")
    c.vline(3, 23, 32, "lt1")
    c.rect(31, 22, 5, 12, "lt3")
    c.vline(32, 23, 32, "lt1")
    c.auto_outline("O")
    return c


def build_exec_monitor(side: str, screen_on: bool = True) -> PixelCanvas:
    """34x26 angled executive monitor with gentle 3/4 inward perspective tilt!"""
    c = PixelCanvas(34, 26)
    c.rect(11, 22, 12, 3, "ch3")
    c.hline(12, 21, 22, "ch1")
    c.rect(15, 18, 4, 5, "ch3")
    # Gently angled bezel (left side 2px taller than right side for natural 3/4 angle!)
    for x in range(2, 32):
        t = (x - 2) / 29.0
        y_top = int(round(2 + t * 2.0))
        y_bot = int(round(19 - t * 1.0))
        for y in range(y_top, y_bot + 1):
            if y == y_top:
                tok = "ch1"
            elif y == y_bot:
                tok = "ch4"
            elif x <= 3 or x >= 30 or y <= y_top + 1 or y >= y_bot - 1:
                tok = "ch2" if x <= 4 else "ch3"
            else:
                tok = "sc0" if screen_on else "scOff"
            c.px(x, y, tok)
    if screen_on:
        # Subtle multi-line angled code/dashboard bars inside screen
        bars = [
            (6, 15, 6, "scT"), (18, 27, 7, "scA"),
            (6, 19, 8, "scP"), (21, 27, 9, "scG"),
            (6, 14, 10, "scG"), (16, 26, 11, "scT"),
            (6, 22, 12, "scA"), (6, 15, 14, "scP"),
        ]
        for bx0, bx1, by, tok in bars:
            for bx in range(bx0, bx1 + 1):
                c.px(bx, by, tok)
        c.px(29, 17, "scG")
    c.auto_outline("O")
    return c.mirror_x() if side == "right" else c


def build_brass_lamp() -> PixelCanvas:
    c = PixelCanvas(22, 32)
    c.rect(10, 27, 10, 4, "brs3")
    c.hline(11, 18, 27, "brs1")
    c.hline(11, 18, 28, "brs2")
    c.line(15, 26, 18, 15, "brs2")
    c.line(14, 26, 17, 15, "brs3")
    c.rect(16, 13, 3, 3, "brs1")
    c.line(16, 13, 9, 6, "brs2")
    c.line(16, 14, 9, 7, "brs3")
    c.ellipse(7.5, 8.0, 5.5, 3.8, "brs2")
    c.ellipse(6.5, 6.8, 3.2, 1.8, "brs1")
    c.hline(3, 11, 10, "brs3")
    c.hline(4, 10, 11, "glow")
    c.hline(5, 9, 12, "brs1")
    c.auto_outline("O")
    return c


def build_sofa(width: int, height: int, has_pillow: bool = True) -> PixelCanvas:
    """Plush 3/4 cozy dusty-teal sofa with rounded cushion pillows & tilted mustard throw pillow."""
    c = PixelCanvas(width, height)
    # Tapered oak wooden feet
    c.rect(5, height - 4, 4, 3, "dk4")
    c.px(5, height - 4, "dk2")
    c.rect(width - 9, height - 4, 4, 3, "dk4")
    c.px(width - 9, height - 4, "dk2")

    back_h = height // 2 + 1
    mid_x = width // 2
    # Rounded plush twin backrest cushions
    c.rounded_rect(5, 2, mid_x - 5, back_h, "sf2")
    c.rounded_rect(mid_x, 2, width - mid_x - 5, back_h, "sf2")
    # Top sunlit cushion rolls & tufted button dimples
    c.hline(7, mid_x - 2, 3, "sf1")
    c.hline(mid_x + 2, width - 8, 3, "sf1")
    c.px(5 + (mid_x - 5) // 2, 2 + back_h // 2, "sf3")
    c.px(mid_x + (width - mid_x - 5) // 2, 2 + back_h // 2, "sf3")
    c.vline(mid_x, 4, back_h, "sf3")

    # Plump front seat cushions + lower apron skirt
    seat_y = back_h
    seat_h = height - seat_y - 4
    c.rounded_rect(5, seat_y, width - 10, seat_h, "sf2")
    c.hline(7, width - 8, seat_y, "sf1")
    c.hline(7, width - 8, seat_y + 1, "sf1")
    c.hline(5, width - 6, height - 6, "sf3")
    c.hline(5, width - 6, height - 5, "sf4")
    c.vline(mid_x, seat_y + 1, height - 7, "sf3")

    # Plush rounded side armrests
    c.rounded_rect(1, 9, 6, height - 13, "sf2")
    c.vline(2, 10, height - 6, "sf1")
    c.vline(6, 11, height - 6, "sf3")
    c.rounded_rect(width - 7, 9, 6, height - 13, "sf3")
    c.vline(width - 6, 10, height - 6, "sf2")
    c.vline(width - 2, 11, height - 6, "sf4")

    # Cozy softly-tilted mustard throw pillow tucked on left cushion!
    if has_pillow:
        px0 = 10 if width >= 48 else 9
        py0 = max(5, back_h - 8)
        for dy in range(10):
            shift = -1 if dy < 3 else (1 if dy > 6 else 0)
            for dx in range(10):
                if (dx in (0, 9)) and (dy in (0, 9)):
                    continue
                tok = "mu1" if (dx < 5 and dy < 5) else ("mu3" if (dx > 7 or dy > 7) else "mu2")
                c.px(px0 + dx + shift, py0 + dy, tok)
        c.px(px0 + 4, py0 + 4, "mu3")  # subtle pillow pinch crease
    c.auto_outline("O")
    return c


def build_coffee_table() -> PixelCanvas:
    c = PixelCanvas(34, 24)
    c.rect(7, 14, 3, 9, "dk4")
    c.rect(24, 14, 3, 9, "dk4")
    c.rect(15, 15, 3, 8, "dk5")
    c.ellipse(17.0, 12.8, 14.5, 5.0, "dk3")
    c.ellipse(17.0, 11.8, 14.2, 4.4, "dk2")
    c.ellipse(15.5, 10.6, 10.5, 2.6, "dk1")
    # Tiny terracotta pot + sculpted leafy sprout
    c.rect(14, 7, 6, 5, "pt2")
    c.hline(13, 20, 7, "pt1")
    c.vline(19, 8, 11, "pt3")
    _draw_leaf(c, 17, 7, -140, 5.5, 2.2)
    _draw_leaf(c, 17, 7, -40, 5.5, 2.2)
    _draw_leaf(c, 17, 7, -90, 5.5, 2.4)
    c.auto_outline("O")
    return c


def build_plant_pot(size: str) -> PixelCanvas:
    """Hand-sculpted botanical houseplants with real pointed leaves & arching stems!"""
    if size == "small":
        c = PixelCanvas(28, 36)
        c.rect(9, 25, 10, 9, "pt2")
        c.rect(8, 23, 12, 3, "pt1")
        c.vline(18, 25, 33, "pt3")
        c.hline(9, 18, 33, "pt4")
        c.hline(10, 17, 24, "soil")
        # Woody stems radiating outward
        c.line(14, 23, 14, 13, "lf4")
        c.line(14, 22, 8, 16, "lf4")
        c.line(14, 22, 20, 16, "lf4")
        # Sculpted pointed leaves at varied natural angles
        for x0, y0, ang, ln, wd in [
            (13, 21, -155, 9.5, 3.2), (15, 21, -25, 9.5, 3.2),
            (12, 17, -135, 10.5, 3.5), (16, 17, -45, 10.5, 3.5),
            (14, 15, -108, 10.0, 3.4), (14, 15, -72, 10.0, 3.4),
            (14, 17, -90, 11.5, 3.6),
        ]:
            _draw_leaf(c, x0, y0, ang, ln, wd)
        c.auto_outline("O")
        return c

    if size == "monstera":
        c = PixelCanvas(42, 58)
        # Tall warm terracotta pot
        c.rect(14, 42, 14, 14, "pt2")
        c.rect(12, 39, 18, 4, "pt1")
        c.vline(27, 42, 55, "pt3")
        c.hline(14, 27, 55, "pt4")
        c.hline(15, 26, 41, "soil")
        # Graceful curved palm/monstera stalks
        stems = [
            (21, 40, 21, 16), (21, 39, 13, 24), (21, 39, 29, 24),
            (21, 36, 10, 32), (21, 36, 32, 32), (21, 34, 16, 18), (21, 34, 26, 18),
        ]
        for x0, y0, x1, y1 in stems:
            c.line(x0, y0, x1, y1, "lf4")
        # Lush broad tropical monstera fronds fanning outward!
        fronds = [
            (12, 31, -162, 11.5, 4.2, False), (30, 31, -18, 11.5, 4.2, False),
            (13, 25, -142, 13.5, 4.8, True), (29, 25, -38, 13.5, 4.8, True),
            (17, 20, -118, 14.5, 5.0, True), (25, 20, -62, 14.5, 5.0, True),
            (21, 19, -90, 15.5, 5.4, True),
            (18, 28, -125, 10.5, 3.8, False), (24, 28, -55, 10.5, 3.8, False),
        ]
        for x0, y0, ang, ln, wd, notch in fronds:
            _draw_leaf(c, x0, y0, ang, ln, wd, notch=notch)
        c.auto_outline("O")
        return c

    # 1F bottom-right lush leafy ficus/rubber plant (38x54)
    c = PixelCanvas(38, 54)
    c.rect(12, 38, 14, 14, "pt2")
    c.rect(10, 35, 18, 4, "pt1")
    c.vline(25, 38, 51, "pt3")
    c.hline(12, 25, 51, "pt4")
    c.hline(13, 24, 37, "soil")
    for x0, y0, x1, y1 in [(19, 36, 19, 14), (19, 35, 12, 24), (19, 35, 26, 24)]:
        c.line(x0, y0, x1, y1, "lf4")
    leaves = [
        (14, 31, -162, 11.0, 3.8), (24, 31, -18, 11.0, 3.8),
        (13, 25, -145, 12.0, 4.2), (25, 25, -35, 12.0, 4.2),
        (16, 20, -120, 12.5, 4.2), (22, 20, -60, 12.5, 4.2),
        (19, 17, -90, 13.5, 4.5),
        (17, 27, -110, 9.5, 3.5), (21, 27, -70, 9.5, 3.5),
    ]
    for x0, y0, ang, ln, wd in leaves:
        _draw_leaf(c, x0, y0, ang, ln, wd)
    c.auto_outline("O")
    return c


def build_sill_plant() -> PixelCanvas:
    c = PixelCanvas(18, 20)
    c.rect(5, 13, 8, 6, "pt2")
    c.rect(4, 12, 10, 2, "pt1")
    c.vline(12, 14, 18, "pt3")
    _draw_leaf(c, 9, 12, -148, 7.0, 2.5)
    _draw_leaf(c, 9, 12, -32, 7.0, 2.5)
    _draw_leaf(c, 9, 12, -112, 7.5, 2.6)
    _draw_leaf(c, 9, 12, -68, 7.5, 2.6)
    _draw_leaf(c, 9, 11, -90, 7.5, 2.6)
    c.auto_outline("O")
    return c


def build_cat_on_rug() -> PixelCanvas:
    """46x26 braided oval cream rug with plump curled sleeping orange tabby cat (NO text!)."""
    c = PixelCanvas(46, 26)
    # Braided oval cream rug with concentric rings
    c.ellipse(23.0, 19.0, 21.0, 5.8, "rg3")
    c.ellipse(23.0, 18.4, 20.0, 5.0, "rg2")
    c.ellipse(22.5, 18.0, 17.5, 3.8, "rg1")
    c.ellipse(22.5, 18.2, 13.0, 2.5, "rg2")
    c.ellipse(22.5, 18.0, 10.5, 1.8, "rg1")
    for x in range(8, 39, 3):
        c.px(x, 22, "rg3")

    # Plump curled orange tabby body
    c.ellipse(25.0, 15.2, 10.2, 5.2, "ct2")
    c.ellipse(24.0, 13.2, 7.8, 3.0, "ct1")
    # Distinct dark ginger tabby stripes curving across back
    for sx in (20, 24, 28, 31):
        c.vline(sx, 11, 14, "ct3")
        c.px(sx + 1, 12, "ct4")
        c.px(sx, 15, "ct3")
    # Fluffy curled striped tail wrapping cleanly around front-right
    c.rect(22, 17, 13, 3, "ct2")
    c.hline(23, 33, 17, "ct1")
    c.px(25, 18, "ct4")
    c.px(29, 18, "ct4")
    c.rect(33, 17, 3, 2, "ctB")

    # Cute round resting cat head + pointy ears + tucked cream paws
    c.ellipse(14.5, 15.0, 5.5, 4.4, "ct2")
    c.ellipse(14.0, 13.6, 3.6, 2.4, "ct1")
    # Pointy ears with pink inner triangles
    c.rect(10, 8, 3, 4, "ct2")
    c.px(11, 8, "ct1")
    c.px(11, 10, "sb")
    c.rect(16, 8, 3, 4, "ct2")
    c.px(17, 8, "ct1")
    c.px(17, 10, "sb")
    # Forehead tabby stripes
    c.px(14, 11, "ct4")
    c.px(13, 12, "ct3")
    c.px(15, 12, "ct3")
    # Peaceful closed sleeping eyes, cute pink nose, cream cheeks & tucked paws
    c.hline(11, 12, 15, "O")
    c.hline(16, 17, 15, "O")
    c.px(14, 16, "sb")
    c.rect(11, 18, 7, 2, "ctB")
    c.px(14, 19, "rg3")  # paw split
    # Sleeping cat sprite without static sleep puffs (tower-scene-ambient animates breathing, tail wag & rising puffs!)
    c.auto_outline("O")
    return c


def build_bookcase(variant: str) -> PixelCanvas:
    if variant == "1f":
        # 52x68 honey-oak bookcase with potted plant sitting cleanly ON TOP plank (zero book overlap!)
        c = PixelCanvas(52, 68)
        c.rect(2, 14, 48, 52, "dk3")
        c.hline(3, 48, 14, "dk1")
        c.hline(3, 48, 15, "dk2")
        c.vline(2, 14, 65, "dk2")
        c.vline(49, 14, 65, "dk4")
        book_colors = ["bkR", "bkB", "bkY", "bkG", "bkP", "bkO", "bkT", "bkC"]
        for shelf_idx, sy in enumerate((17, 29, 41, 53)):
            c.rect(5, sy, 42, 9, "dk3")
            c.hline(5, 46, sy + 9, "dk2")
            c.hline(5, 46, sy + 10, "dk4")
            bx = 6
            bi = shelf_idx * 3
            while bx < 43:
                bw = 3 if (bi % 3 != 0) else 4
                bh = 7 + (bi % 2)
                col = book_colors[bi % len(book_colors)]
                if bx + bw <= 46:
                    c.rect(bx, sy + 9 - bh, bw, bh, col)
                    c.hline(bx, bx + bw - 1, sy + 10 - bh, "w")
                bx += bw + (1 if bi % 4 == 2 else 0)
                bi += 1
        # Compact terracotta tabletop plant resting cleanly on top plank (y=0..13, pot base y=13!)
        top_plant = PixelCanvas(16, 15)
        top_plant.rect(5, 9, 6, 5, "pt2")
        top_plant.rect(4, 8, 8, 2, "pt1")
        top_plant.vline(10, 10, 13, "pt3")
        _draw_leaf(top_plant, 8, 8, -145, 5.5, 2.2)
        _draw_leaf(top_plant, 8, 8, -35, 5.5, 2.2)
        _draw_leaf(top_plant, 8, 8, -110, 6.2, 2.3)
        _draw_leaf(top_plant, 8, 8, -70, 6.2, 2.3)
        _draw_leaf(top_plant, 8, 7, -90, 6.2, 2.4)
        top_plant.auto_outline("O")
        c.blit(top_plant, 18, 0)
        c.auto_outline("O")
        return c

    # 2F tall walnut bookcase (58x78) with globe + delicate trailing ivy leaves!
    c = PixelCanvas(58, 78)
    c.rect(2, 14, 52, 62, "wn2")
    c.hline(3, 52, 14, "wn1")
    c.vline(2, 14, 75, "wn1")
    c.vline(53, 14, 75, "wn4")
    book_colors = ["bkB", "bkR", "bkY", "bkP", "bkG", "bkO", "bkT", "bkC"]
    for shelf_idx, sy in enumerate((18, 31, 44)):
        c.rect(5, sy, 46, 10, "wn5")
        c.hline(5, 50, sy + 10, "wn1")
        c.hline(5, 50, sy + 11, "wn4")
        max_x = 34 if shelf_idx == 0 else 48
        bx = 6
        bi = shelf_idx * 5 + 1
        while bx < max_x:
            bw = 3 if (bi % 2 == 0) else 4
            bh = 8 + (bi % 2)
            col = book_colors[bi % len(book_colors)]
            if bx + bw <= max_x + 1:
                c.rect(bx, sy + 10 - bh, bw, bh, col)
                c.hline(bx, bx + bw - 1, sy + 11 - bh, "w")
            bx += bw + (1 if bi % 5 == 0 else 0)
            bi += 1
    # Terrestrial globe on top-right shelf
    c.ellipse(42.5, 22.5, 4.5, 4.5, "sky2")
    c.ellipse(41.5, 21.5, 2.5, 2.5, "lf2")
    c.rect(43, 23, 3, 2, "lf1")
    c.hline(39, 45, 27, "brs2")
    c.vline(42, 26, 27, "brs3")
    # Bottom twin walnut cabinet doors with brass pulls
    c.box(6, 58, 21, 15, "wn4", "wn3")
    c.box(29, 58, 21, 15, "wn4", "wn3")
    c.px(24, 65, "brs1")
    c.px(31, 65, "brs1")
    # Delicate botanical trailing pothos ivy cascading from top-right!
    c.line(42, 11, 51, 22, "lf4")
    c.line(51, 22, 49, 36, "lf4")
    c.line(48, 13, 55, 28, "lf4")
    ivy_leaves = [
        (37, 12, -140, 6.5, 2.8), (42, 11, -110, 7.0, 2.8),
        (46, 11, -60, 7.0, 2.8), (49, 13, -20, 6.5, 2.6),
        (47, 17, 45, 6.0, 2.5), (52, 18, 25, 5.5, 2.4),
        (50, 23, 130, 5.5, 2.4), (53, 25, 60, 5.5, 2.4),
        (49, 30, 125, 5.0, 2.2), (52, 32, 75, 5.0, 2.2),
        (50, 37, 95, 4.8, 2.2),
    ]
    for x0, y0, ang, ln, wd in ivy_leaves:
        _draw_leaf(c, x0, y0, ang, ln, wd)
    c.auto_outline("O")
    return c


def build_filing_cabinet() -> PixelCanvas:
    """18x32 compact walnut filing cabinet beside 2F bookcase (per spec-v1 §4)."""
    c = PixelCanvas(18, 32)
    c.rect(2, 2, 14, 28, "wn2")
    c.hline(3, 14, 2, "wn1")
    c.vline(2, 2, 29, "wn1")
    c.vline(15, 2, 29, "wn4")
    for dy in (5, 13, 21):
        c.box(4, dy, 10, 7, "wn4", "wn3")
        c.hline(5, 12, dy + 1, "wn2")
        c.hline(7, 10, dy + 3, "brs2")
        c.px(8, dy + 3, "brs1")
    c.auto_outline("O")
    return c


def build_easel_whiteboard() -> PixelCanvas:
    """38x60 A-frame easel whiteboard with warm ivory board surface & tray."""
    c = PixelCanvas(38, 60)
    c.line(7, 44, 4, 57, "ch2")
    c.line(8, 44, 5, 57, "ch3")
    c.line(30, 44, 33, 57, "ch2")
    c.line(31, 44, 34, 57, "ch3")
    c.hline(6, 31, 52, "ch3")
    c.rect(3, 4, 32, 40, "ch2")
    c.hline(4, 33, 4, "ch1")
    c.vline(3, 4, 43, "ch1")
    c.rect(5, 6, 28, 36, "wl1")
    c.hline(5, 32, 6, "g")
    c.vline(5, 6, 41, "w")
    c.rect(3, 43, 32, 3, "ch1")
    c.hline(4, 33, 45, "ch3")
    c.hline(8, 12, 42, "bkR")
    c.hline(15, 19, 42, "bkB")
    c.hline(22, 25, 42, "ch4")
    c.auto_outline("O")
    return c


def build_kanban_board() -> PixelCanvas:
    c = PixelCanvas(38, 30)
    c.rect(1, 1, 36, 28, "dk2")
    c.hline(2, 35, 1, "dk1")
    c.hline(2, 35, 28, "dk4")
    c.rect(3, 3, 32, 24, "wl1")
    c.rect(5, 5, 28, 3, "g")
    c.rect(5, 10, 6, 6, "mu1")
    c.rect(5, 18, 6, 6, "mu2")
    c.rect(12, 10, 6, 6, "cN1")
    c.rect(12, 18, 6, 5, "cL1")
    c.rect(19, 10, 6, 6, "sf1")
    c.rect(19, 18, 6, 6, "bg1")
    c.rect(26, 10, 6, 6, "bb1")
    c.auto_outline("O")
    return c


def build_wall_clock() -> PixelCanvas:
    c = PixelCanvas(18, 18)
    c.ellipse(9.0, 9.0, 7.6, 7.6, "dk4")
    c.ellipse(9.0, 9.0, 6.2, 6.2, "w")
    c.ellipse(8.5, 8.5, 5.2, 5.2, "wl1")
    c.px(9, 4, "O")
    c.px(9, 14, "O")
    c.px(4, 9, "O")
    c.px(14, 9, "O")
    c.vline(9, 5, 9, "O")
    c.hline(9, 13, 9, "O")
    c.px(9, 9, "bkR")
    c.auto_outline("O")
    return c


def build_sunset_painting(skewed: bool = False) -> PixelCanvas:
    c = PixelCanvas(24, 32)
    c.rect(1, 2, 22, 28, "dk2")
    c.hline(2, 21, 2, "dk1")
    c.hline(2, 21, 29, "dk4")
    c.rect(3, 4, 18, 8, "sn1")
    c.rect(3, 12, 18, 6, "sn2")
    c.rect(3, 18, 18, 4, "sn3")
    c.ellipse(14.5, 11.5, 3.0, 3.0, "glow")
    for x in range(3, 21):
        h1 = 22 - max(0, 7 - abs(x - 8))
        h2 = 23 - max(0, 8 - abs(x - 16))
        for y in range(min(h1, h2), 28):
            c.px(x, y, "sn4" if y < 23 else "sn5")
    c.auto_outline("O")
    if skewed:
        out = PixelCanvas(22, 36)
        for x in range(20):
            src_x = int(x * 24 / 20)
            dy = int((20 - x) * 0.22)
            for y in range(32):
                tok = c.get(src_x, y)
                if tok != ".":
                    out.px(x + 1, y + dy, tok)
        return out
    return c


def build_agent_loft_plaque() -> PixelCanvas:
    """40x19 brass-and-walnut framed 'AGENT LOFT' brand plaque with pixel building mark (2F wall)."""
    c = PixelCanvas(40, 19)
    # Outer walnut & brass frame
    c.rect(1, 1, 38, 17, "wn3")
    c.hline(2, 37, 1, "brs2")
    c.hline(2, 37, 17, "wn5")
    c.box(2, 2, 36, 15, "brs2", "cR4")
    c.hline(3, 36, 2, "brs1")
    c.hline(3, 36, 3, "cR3")
    # Tiny 7x11 Agent Loft pixel building icon on left (x=4..10, y=4..14)
    c.rect(4, 6, 7, 9, "cR2")
    c.hline(5, 9, 5, "cR1")
    c.hline(6, 8, 4, "brs1")
    c.rect(5, 7, 2, 2, "gold1")
    c.rect(8, 7, 2, 2, "gold1")
    c.rect(5, 10, 2, 2, "gold1")
    c.rect(8, 10, 2, 2, "gold1")
    c.rect(7, 13, 2, 2, "brs2")
    # Crisp 4x5 uppercase "AGENT" (y=4..8, x=13..35, with 2px right margin before brass frame!)
    letters_row1 = [
        (13, [".##.", "#..#", "####", "#..#", "#..#"]),  # A
        (18, [".###", "#...", "#.##", "#..#", ".###"]),  # G
        (23, ["####", "#...", "###.", "#...", "####"]),  # E
        (28, ["#..#", "##.#", "#.##", "#..#", "#..#"]),  # N
        (33, ["###", ".#.", ".#.", ".#.", ".#."]),       # T
    ]
    for lx, glyph in letters_row1:
        c.stamp_ascii(lx, 4, glyph, {"#": "w"})
    # Crisp 4x5 uppercase "LOFT" in warm gold-cream (y=10..14, x=16..34)
    letters_row2 = [
        (16, ["#...", "#...", "#...", "#...", "####"]),  # L
        (21, [".##.", "#..#", "#..#", "#..#", ".##."]),  # O
        (26, ["####", "#...", "###.", "#...", "#..."]),  # F
        (31, ["###", ".#.", ".#.", ".#.", ".#."]),       # T
    ]
    for lx, glyph in letters_row2:
        c.stamp_ascii(lx, 10, glyph, {"#": "gold1"})
    c.auto_outline("O")
    return c


def build_elevator_door() -> PixelCanvas:
    c = PixelCanvas(28, 66)
    c.rect(8, 1, 12, 5, "wn3")
    c.hline(9, 18, 1, "brs2")
    c.rect(11, 2, 6, 3, "glow")
    c.px(13, 3, "brs2")
    c.rect(2, 7, 24, 58, "wn2")
    c.hline(3, 24, 7, "wn1")
    c.vline(2, 7, 64, "wn1")
    c.vline(25, 7, 64, "wn4")
    c.box(4, 9, 20, 56, "brs3", "brs2")
    c.rect(5, 10, 9, 54, "dk3")
    c.rect(14, 10, 9, 54, "dk3")
    c.box(6, 13, 7, 22, "dk4", "dk2")
    c.hline(7, 11, 14, "dk1")
    c.box(15, 13, 7, 22, "dk4", "dk2")
    c.hline(16, 20, 14, "dk1")
    c.box(6, 38, 7, 22, "dk4", "dk2")
    c.box(15, 38, 7, 22, "dk4", "dk2")
    c.vline(13, 10, 63, "wn5")
    c.vline(14, 10, 63, "wn4")
    c.vline(11, 32, 39, "brs1")
    c.vline(16, 32, 39, "brs1")
    c.rect(0, 33, 3, 7, "brs2")
    c.px(1, 35, "glow")
    c.px(1, 37, "brs4")
    c.auto_outline("O")
    return c


def build_roof_planter() -> PixelCanvas:
    c = PixelCanvas(42, 18)
    for lx, ang, ln in [
        (11, -135, 7.5), (15, -90, 8.0), (21, -110, 8.5),
        (23, -70, 8.5), (29, -90, 8.0), (31, -45, 7.5),
    ]:
        _draw_leaf(c, lx, 11, ang, ln, 3.0)
    for fx, fy, col in [(10, 6, "mu1"), (20, 4, "cN1"), (24, 7, "mu1"), (32, 6, "cN1")]:
        c.px(fx, fy, col)
    c.rect(3, 10, 36, 7, "wf2")
    c.hline(4, 37, 10, "wf1")
    c.hline(3, 38, 13, "wf3")
    c.hline(3, 38, 16, "wf4")
    c.auto_outline("O")
    return c


def build_roof_skylight() -> PixelCanvas:
    c = PixelCanvas(54, 14)
    c.rect(2, 5, 50, 8, "wf3")
    c.hline(4, 49, 2, "wf2")
    c.rect(5, 3, 44, 8, "sky2")
    c.hline(6, 47, 3, "sky3")
    for mx in (16, 27, 38):
        c.vline(mx, 3, 10, "wf2")
    c.line(8, 9, 13, 4, "cld1")
    c.line(20, 9, 25, 4, "cld1")
    c.line(31, 9, 36, 4, "cld1")
    c.hline(2, 51, 11, "wf2")
    c.hline(2, 51, 12, "wf4")
    c.auto_outline("O")
    return c


def build_ground_bush() -> PixelCanvas:
    c = PixelCanvas(34, 16)
    for lx, ly, ang, ln, wd in [
        (11, 13, -150, 9.0, 3.4), (15, 13, -115, 10.5, 3.8),
        (18, 13, -85, 11.0, 4.0), (21, 13, -60, 10.0, 3.6),
        (24, 13, -30, 8.8, 3.2),
    ]:
        _draw_leaf(c, lx, ly, ang, ln, wd)
    for fx, fy, col in [(11, 8, "mu1"), (22, 7, "cN1")]:
        c.px(fx, fy, col)
    c.auto_outline("O")
    return c


def build_layouts() -> dict[str, object]:
    """384x160 layout satisfying all 3 hit-box containment + disjointness + 44x12 plate-zone invariants."""
    anchors = {
        "regularSeats": [
            # Back row hit rects: y=30..87 (height 58), strictly disjoint from front row y=89..146!
            {
                "hit": {"x": 55, "y": 30, "width": 72, "height": 58},
                "plate": {"x": 96, "y": 87},
                "desk": {"x": 102, "y": 67},
            },
            {
                "hit": {"x": 161, "y": 30, "width": 68, "height": 58},
                "plate": {"x": 200, "y": 87},
                "desk": {"x": 204, "y": 67},
            },
            {
                "hit": {"x": 259, "y": 30, "width": 70, "height": 58},
                "plate": {"x": 296, "y": 87},
                "desk": {"x": 284, "y": 67},
            },
            # Front row hit rects: y=89..146 (height 58), containing person, chair, desk, monitor & 16x16 bubble!
            {
                "hit": {"x": 99, "y": 89, "width": 72, "height": 58},
                "plate": {"x": 142, "y": 146},
                "desk": {"x": 148, "y": 126},
            },
            {
                "hit": {"x": 215, "y": 89, "width": 70, "height": 58},
                "plate": {"x": 253, "y": 146},
                "desk": {"x": 242, "y": 126},
            },
        ],
        # Commander hit rect: y=25..129 (height 105), fully contains R3, execChair, execDesk & 16x16 bubble!
        "commanderSeat": {
            "hit": {"x": 125, "y": 25, "width": 158, "height": 105},
            "plate": {"x": 204, "y": 129},
            "desk": {"x": 204, "y": 80},
        },
        "commanderBoard": {"x": 304, "y": 50, "width": 38, "height": 60},
        "floorLabel": {"x": 14, "y": 12},
        "elevator": {"x": 360, "y": 58},
    }

    regular_seats_draw = [
        {
            "facing": "right",
            "chairX": 56, "chairY": 54,
            "personX": 58, "personY": 44,
            "deskX": 74, "deskY": 64,
            "monitorX": 96, "monitorY": 50,
            "keyboardX": 82, "keyboardY": 66,
            "prop": "mug", "propX": 117, "propY": 62,
            "bubbleX": 74, "bubbleY": 30,
        },
        {
            "facing": "right",
            "emptyChairX": 175, "emptyChairY": 54,
            "chairX": 162, "chairY": 54,
            "personX": 164, "personY": 44,
            "deskX": 176, "deskY": 64,
            "monitorX": 199, "monitorY": 50,
            "keyboardX": 184, "keyboardY": 66,
            "prop": "penCup", "propX": 220, "propY": 60,
            "bubbleX": 180, "bubbleY": 30,
        },
        {
            "facing": "left",
            "chairX": 304, "chairY": 54,
            "personX": 298, "personY": 44,
            "deskX": 260, "deskY": 64,
            "monitorX": 268, "monitorY": 50,
            "keyboardX": 290, "keyboardY": 66,
            "prop": "mug", "propX": 261, "propY": 62,
            "bubbleX": 292, "bubbleY": 30,
        },
        {
            "facing": "right",
            "chairX": 100, "chairY": 113,
            "personX": 102, "personY": 103,
            "deskX": 118, "deskY": 123,
            "monitorX": 140, "monitorY": 109,
            "keyboardX": 126, "keyboardY": 125,
            "prop": "mug", "propX": 161, "propY": 121,
            "bubbleX": 124, "bubbleY": 89,
        },
        {
            "facing": "left",
            "chairX": 260, "chairY": 113,
            "personX": 254, "personY": 103,
            "deskX": 216, "deskY": 123,
            "monitorX": 224, "monitorY": 109,
            "keyboardX": 246, "keyboardY": 125,
            "prop": "penCup", "propX": 217, "propY": 119,
            "bubbleX": 243, "bubbleY": 89,
        },
    ]

    return {
        "artVersion": "m3-v2",
        "anchors": anchors,
        "regularSeatsDraw": regular_seats_draw,
        "commanderDraw": {
            "chairX": 185, "chairY": 44,
            "personX": 188, "personY": 38,
            "deskX": 126, "deskY": 76,
            "monitorLeftX": 146, "monitorLeftY": 58,
            "monitorRightX": 228, "monitorRightY": 58,
            "keyboardX": 197, "keyboardY": 78,
            "foldersX": 130, "foldersY": 72,
            "mugX": 181, "mugY": 72,
            "lampX": 256, "lampY": 50,
            "penCupX": 250, "penCupY": 71,
            "bubbleX": 212, "bubbleY": 26,
        },
    }


def generate_all(root: Path) -> None:
    out_dir = root / "src/renderer/src/assets/pixel-tower"
    out_dir.mkdir(parents=True, exist_ok=True)

    sprites: dict[str, dict[str, object]] = {
        "desk1f": build_desk_1f().encode(),
        "chairRight": build_chair_side_right().encode(),
        "chairLeft": build_chair_side_right().mirror_x().encode(),
        "chairBack": build_chair_back().encode(),
        "monitorLeftOn": build_monitor("left", True).encode(),
        "monitorLeftOff": build_monitor("left", False).encode(),
        "monitorRightOn": build_monitor("right", True).encode(),
        "monitorRightOff": build_monitor("right", False).encode(),
        "keyboard": build_keyboard().encode(),
        "mug": build_mug().encode(),
        "execMug": build_exec_mug().encode(),
        "penCup": build_pen_cup().encode(),
        "foldersPurple": build_folders_purple().encode(),
        "execDesk": build_exec_desk().encode(),
        "execChair": build_exec_chair().encode(),
        "execMonitorLeftOn": build_exec_monitor("left", True).encode(),
        "execMonitorLeftOff": build_exec_monitor("left", False).encode(),
        "execMonitorRightOn": build_exec_monitor("right", True).encode(),
        "execMonitorRightOff": build_exec_monitor("right", False).encode(),
        "brassLamp": build_brass_lamp().encode(),
        "sofa1f": build_sofa(52, 32, True).encode(),
        "sofa2f": build_sofa(46, 36, True).encode(),
        "coffeeTable2f": build_coffee_table().encode(),
        "plantSmall1f": build_plant_pot("small").encode(),
        "plantLarge1f": build_plant_pot("large").encode(),
        "monstera2f": build_plant_pot("monstera").encode(),
        "sillPlant": build_sill_plant().encode(),
        "catRug1f": build_cat_on_rug().encode(),
        "bookcase1f": build_bookcase("1f").encode(),
        "bookcase2f": build_bookcase("2f").encode(),
        "filingCabinet2f": build_filing_cabinet().encode(),
        "easelWhiteboard": build_easel_whiteboard().encode(),
        "kanban1f": build_kanban_board().encode(),
        "clock1f": build_wall_clock().encode(),
        "paintingSkew": build_sunset_painting(True).encode(),
        "agentLoftPlaque": build_agent_loft_plaque().encode(),
        "elevatorDoor": build_elevator_door().encode(),
        "roofPlanter": build_roof_planter().encode(),
        "roofSkylight": build_roof_skylight().encode(),
        "groundBush": build_ground_bush().encode(),
        **build_m3_variant_sprites(),
    }

    (out_dir / "scene-sprites.json").write_text(
        json.dumps({"artVersion": "m3-v2", "sprites": sprites}, separators=(",", ":")) + "\n",
        encoding="utf-8",
    )
    (out_dir / "scene-layouts.json").write_text(
        json.dumps(build_layouts(), indent=2) + "\n",
        encoding="utf-8",
    )
    print(f"Generated scene-sprites.json v2 ({len(sprites)} sprites)")


if __name__ == "__main__":
    generate_all(Path(__file__).resolve().parents[3])
