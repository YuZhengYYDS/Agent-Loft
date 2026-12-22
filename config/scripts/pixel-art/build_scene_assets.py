"""Authoring script for Living Pixel Tower M1.1 (256x112 floor, 256x24 roof, 256x16 ground).

Generates:
  - src/renderer/src/assets/pixel-tower/scene-sprites.json
  - src/renderer/src/assets/pixel-tower/scene-layouts.json

Proportion targets (matching reference.png at 256x112):
  - Regular desk: 48x22 (18.75% of 256px floor width; target 18-20%)
  - Commander executive desk: 102x38 (39.84% of 256px floor width; target ~40%)
  - Characters stay full 28x40 side / 32x40 front (~33% of 112px floor height; target >=22%)
  - Furniture & decor redrawn cleanly at crisp 16-bit density for 3x-4x viewing.
"""

from __future__ import annotations

import json
import math
from pathlib import Path

from pixel_canvas import PixelCanvas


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
    """50x22 front-elevated 3/4 honey-oak office desk (48px visible = 18.75% of 256px floor)."""
    c = PixelCanvas(50, 22)
    # Sunlit beveled tabletop (y=1..7)
    c.rect(2, 1, 46, 6, "dk2")
    c.hline(3, 46, 1, "dk1")
    c.hline(3, 46, 2, "dk1")
    c.hline(2, 47, 6, "dk3")
    c.hline(2, 47, 7, "dk4")
    c.hline(6, 16, 4, "dk1")
    c.hline(25, 37, 5, "dk3")
    # Front apron / modesty panel
    c.rect(5, 8, 40, 4, "dk3")
    c.hline(6, 43, 8, "dk4")
    c.hline(6, 43, 11, "dk4")
    # Tapered oak legs + recessed inner depth legs
    c.rect(3, 8, 4, 13, "dk3")
    c.vline(3, 8, 20, "dk2")
    c.vline(6, 8, 20, "dk4")
    c.rect(43, 8, 4, 13, "dk3")
    c.vline(43, 8, 20, "dk2")
    c.vline(46, 8, 20, "dk4")
    c.rect(9, 12, 3, 6, "dk5")
    c.rect(38, 12, 3, 6, "dk5")
    # Right side pedestal drawers
    c.rect(34, 8, 9, 10, "dk3")
    c.box(35, 9, 7, 4, "dk4", "dk2")
    c.hline(37, 39, 11, "dk5")
    c.box(35, 14, 7, 4, "dk4", "dk2")
    c.hline(37, 39, 16, "dk5")
    c.auto_outline("O")
    return c


def build_chair_side_right() -> PixelCanvas:
    """20x28 ergonomic charcoal office chair facing RIGHT (mirrored for left)."""
    c = PixelCanvas(20, 28)
    c.rect(2, 3, 5, 13, "ch2")
    c.vline(2, 4, 14, "ch1")
    c.vline(6, 4, 15, "ch3")
    c.hline(3, 6, 2, "ch1")
    c.rect(3, 10, 3, 3, "ch3")
    c.rect(4, 16, 3, 3, "ch3")
    c.rect(5, 17, 11, 3, "ch2")
    c.hline(6, 15, 17, "ch1")
    c.hline(5, 15, 19, "ch3")
    c.rect(6, 14, 8, 2, "ch1")
    c.rect(8, 16, 2, 2, "ch3")
    c.rect(9, 20, 3, 4, "ch3")
    c.vline(9, 20, 23, "ch2")
    c.hline(4, 16, 24, "ch3")
    c.hline(5, 15, 23, "ch2")
    c.rect(3, 25, 3, 2, "ch4")
    c.rect(9, 25, 3, 2, "ch4")
    c.rect(15, 25, 3, 2, "ch4")
    c.auto_outline("O")
    return c


def build_chair_back() -> PixelCanvas:
    """20x28 rear-facing ergonomic chair for empty Seat 1."""
    c = PixelCanvas(20, 28)
    c.rect(4, 2, 12, 14, "ch2")
    c.hline(6, 13, 1, "ch1")
    c.hline(5, 14, 2, "ch1")
    c.rect(5, 3, 3, 12, "ch1")
    c.rect(13, 3, 3, 12, "ch3")
    c.hline(5, 14, 10, "ch3")
    c.hline(6, 13, 15, "ch3")
    c.rect(1, 12, 3, 4, "ch2")
    c.vline(1, 12, 15, "ch1")
    c.rect(16, 12, 3, 4, "ch3")
    c.rect(4, 16, 12, 4, "ch3")
    c.hline(5, 14, 16, "ch2")
    c.rect(8, 20, 4, 4, "ch3")
    c.vline(9, 20, 23, "ch2")
    c.hline(4, 15, 24, "ch3")
    c.hline(5, 14, 23, "ch2")
    c.rect(3, 25, 3, 2, "ch4")
    c.rect(8, 25, 4, 2, "ch4")
    c.rect(14, 25, 3, 2, "ch4")
    c.auto_outline("O")
    return c


def build_monitor(facing: str, screen_on: bool = True) -> PixelCanvas:
    """20x17 widescreen desk monitor."""
    c = PixelCanvas(20, 17)
    c.rect(6, 14, 8, 2, "ch3")
    c.hline(7, 12, 14, "ch2")
    c.rect(9, 12, 2, 3, "ch3")
    c.rect(2, 2, 16, 10, "ch3")
    c.hline(3, 16, 2, "ch1")
    c.vline(2, 2, 11, "ch2")
    c.hline(2, 17, 11, "ch4")
    c.rect(4, 4, 12, 6, "sc0" if screen_on else "scOff")
    if screen_on:
        c.hline(4, 15, 4, "sc1")
        c.hline(5, 10, 5, "scT")
        c.hline(6, 13, 7, "scA")
        c.hline(5, 9, 8, "scP")
        c.hline(11, 14, 8, "scG")
        c.px(16, 10, "scG")
    c.auto_outline("O")
    return c.mirror_x() if facing == "right" else c


def build_keyboard() -> PixelCanvas:
    c = PixelCanvas(12, 4)
    c.rect(1, 1, 10, 2, "ch2")
    c.hline(2, 9, 1, "ch1")
    for x in range(2, 10, 2):
        c.px(x, 2, "g")
    c.auto_outline("O")
    return c


def build_mug() -> PixelCanvas:
    """7x8 shaded ceramic coffee mug with handle for 1F desks."""
    c = PixelCanvas(7, 8)
    c.rect(1, 2, 4, 5, "w")
    c.vline(3, 3, 6, "wl1")
    c.vline(4, 2, 6, "g")
    c.hline(2, 3, 2, "dk5")
    c.px(5, 3, "w")
    c.px(5, 4, "g")
    c.px(5, 5, "g")
    c.auto_outline("O")
    return c


def build_exec_mug() -> PixelCanvas:
    """9x9 executive white ceramic coffee mug with rim, dark coffee, and curved C-handle."""
    c = PixelCanvas(9, 9)
    c.rect(1, 2, 5, 6, "w")
    c.vline(1, 2, 7, "w")
    c.vline(4, 3, 7, "wl1")
    c.vline(5, 2, 7, "g")
    c.hline(2, 4, 7, "g")
    c.hline(2, 4, 2, "dk5")
    c.px(2, 3, "dk4")
    # Crisp C-shaped handle with open center
    c.px(6, 3, "w")
    c.px(7, 4, "w")
    c.px(7, 5, "g")
    c.px(6, 6, "g")
    c.auto_outline("O")
    return c


def build_pen_cup() -> PixelCanvas:
    c = PixelCanvas(6, 8)
    c.rect(1, 3, 4, 4, "dk2")
    c.vline(4, 3, 6, "dk4")
    c.vline(1, 1, 2, "bkR")
    c.vline(3, 1, 2, "bkB")
    c.vline(4, 2, 2, "bkY")
    c.auto_outline("O")
    return c


def build_folders_purple() -> PixelCanvas:
    c = PixelCanvas(13, 8)
    c.rect(1, 4, 11, 3, "cR3")
    c.hline(2, 10, 4, "cR2")
    c.hline(2, 10, 5, "w")
    c.rect(2, 1, 10, 3, "cR2")
    c.hline(3, 10, 1, "cR1")
    c.hline(3, 10, 2, "w")
    c.auto_outline("O")
    return c


def build_exec_desk() -> PixelCanvas:
    """104x38 grand dark-walnut double-pedestal commander desk (102px visible = 39.84% of 256px floor)."""
    c = PixelCanvas(104, 38)
    # Beveled sunlit walnut desktop (y=1..9)
    c.rect(2, 1, 100, 8, "wn2")
    c.hline(3, 100, 1, "wn1")
    c.hline(3, 100, 2, "wn1")
    c.hline(2, 101, 7, "wn3")
    c.hline(2, 101, 8, "wn4")
    c.hline(2, 101, 9, "wn5")
    for gx, gw, gy in [(10, 20, 4), (42, 24, 5), (74, 20, 4), (24, 18, 6)]:
        c.hline(gx, gx + gw, gy, "wn1" if gy == 4 else "wn3")
    # Front walnut body (y=10..35)
    c.rect(5, 10, 94, 25, "wn3")
    c.hline(5, 98, 10, "wn5")
    c.hline(5, 98, 11, "wn2")
    # Left pedestal, ceremonial center panel, right pedestal
    for px0, pw in [(8, 23), (34, 36), (73, 23)]:
        c.box(px0, 13, pw, 19, "wn4", "wn2")
        c.box(px0 + 2, 15, pw - 4, 15, "wn3", "wn3")
        c.hline(px0 + 3, px0 + pw - 4, 15, "wn1")
        c.vline(px0 + 2, 15, 29, "wn1")
        c.hline(px0 + 3, px0 + pw - 4, 29, "wn4")
        c.vline(px0 + pw - 3, 16, 29, "wn4")
    # Brass drawer pulls on twin pedestals
    c.hline(16, 22, 19, "brs2")
    c.hline(17, 21, 18, "brs1")
    c.hline(81, 87, 19, "brs2")
    c.hline(82, 86, 18, "brs1")
    # Baseboard plinth
    c.rect(3, 33, 98, 4, "wn4")
    c.hline(4, 99, 33, "wn2")
    c.hline(4, 99, 36, "wn5")
    c.auto_outline("O")
    return c


def build_exec_chair() -> PixelCanvas:
    """32x34 high-back tufted warm brown leather commander chair."""
    c = PixelCanvas(32, 34)
    c.rect(5, 2, 22, 28, "lt2")
    c.hline(8, 23, 1, "lt1")
    c.hline(7, 24, 2, "lt1")
    c.rect(6, 3, 3, 25, "lt1")
    c.rect(23, 3, 4, 26, "lt3")
    for ty in (8, 15, 22):
        c.hline(8, 23, ty, "lt3")
        c.px(12, ty, "lt4")
        c.px(19, ty, "lt4")
        c.px(12, ty - 1, "lt1")
        c.px(19, ty - 1, "lt1")
    c.rect(2, 18, 4, 10, "lt3")
    c.vline(3, 19, 27, "lt1")
    c.rect(26, 18, 4, 10, "lt3")
    c.vline(27, 19, 27, "lt1")
    c.auto_outline("O")
    return c


def build_exec_monitor(side: str, screen_on: bool = True) -> PixelCanvas:
    """26x21 angled executive widescreen monitor."""
    c = PixelCanvas(26, 21)
    c.rect(8, 18, 10, 2, "ch3")
    c.hline(9, 16, 18, "ch1")
    c.rect(11, 15, 4, 4, "ch3")
    for x in range(2, 24):
        t = (x - 2) / 21.0
        y_top = int(round(2 + t * 1.6))
        y_bot = int(round(15 - t * 0.8))
        for y in range(y_top, y_bot + 1):
            if y == y_top:
                tok = "ch1"
            elif y == y_bot:
                tok = "ch4"
            elif x <= 3 or x >= 22 or y <= y_top + 1 or y >= y_bot - 1:
                tok = "ch2" if x <= 4 else "ch3"
            else:
                tok = "sc0" if screen_on else "scOff"
            c.px(x, y, tok)
    if screen_on:
        bars = [
            (5, 12, 5, "scT"), (14, 20, 6, "scA"),
            (5, 15, 7, "scP"), (17, 20, 8, "scG"),
            (5, 11, 9, "scG"), (13, 19, 10, "scT"),
            (5, 17, 11, "scA"),
        ]
        for bx0, bx1, by, tok in bars:
            for bx in range(bx0, bx1 + 1):
                c.px(bx, by, tok)
        c.px(21, 14, "scG")
    c.auto_outline("O")
    return c.mirror_x() if side == "right" else c


def build_brass_lamp() -> PixelCanvas:
    """18x26 classic warm brass architect desk lamp."""
    c = PixelCanvas(18, 26)
    c.rect(8, 22, 8, 3, "brs3")
    c.hline(9, 14, 22, "brs1")
    c.line(12, 21, 15, 12, "brs2")
    c.line(11, 21, 14, 12, "brs3")
    c.rect(13, 10, 3, 3, "brs1")
    c.line(13, 10, 8, 5, "brs2")
    c.line(13, 11, 8, 6, "brs3")
    c.ellipse(6.5, 6.8, 4.5, 3.0, "brs2")
    c.ellipse(5.8, 5.8, 2.5, 1.4, "brs1")
    c.hline(3, 9, 8, "brs3")
    c.hline(4, 8, 9, "glow")
    c.auto_outline("O")
    return c


def build_sofa(width: int, height: int) -> PixelCanvas:
    """Compact plush 3/4 dusty-teal sofa with rounded cushions & tilted mustard throw pillow."""
    c = PixelCanvas(width, height)
    c.rect(4, height - 3, 3, 2, "dk4")
    c.rect(width - 7, height - 3, 3, 2, "dk4")
    back_h = height // 2 + 1
    mid_x = width // 2
    c.rounded_rect(4, 2, mid_x - 4, back_h, "sf2")
    c.rounded_rect(mid_x, 2, width - mid_x - 4, back_h, "sf2")
    c.hline(6, mid_x - 2, 3, "sf1")
    c.hline(mid_x + 2, width - 7, 3, "sf1")
    c.vline(mid_x, 4, back_h, "sf3")
    seat_y = back_h
    seat_h = height - seat_y - 3
    c.rounded_rect(4, seat_y, width - 8, seat_h, "sf2")
    c.hline(6, width - 7, seat_y, "sf1")
    c.hline(4, width - 5, height - 4, "sf4")
    c.vline(mid_x, seat_y + 1, height - 5, "sf3")
    c.rounded_rect(1, 7, 5, height - 10, "sf2")
    c.vline(2, 8, height - 5, "sf1")
    c.rounded_rect(width - 6, 7, 5, height - 10, "sf3")
    c.vline(width - 2, 8, height - 5, "sf4")
    # Plump square mustard throw pillow with rounded corners & sunlit top crease
    px0 = 8 if width >= 34 else 7
    py0 = max(4, back_h - 6)
    c.rounded_rect(px0, py0, 8, 7, "mu2")
    c.hline(px0 + 1, px0 + 6, py0, "mu1")
    c.rect(px0 + 1, py0 + 1, 3, 3, "mu1")
    c.hline(px0 + 1, px0 + 6, py0 + 6, "mu3")
    c.vline(px0 + 7, py0 + 1, py0 + 5, "mu3")
    c.px(px0 + 3, py0 + 3, "mu3")
    c.auto_outline("O")
    return c


def build_coffee_table() -> PixelCanvas:
    """24x18 round oak side table with tiny green sprout."""
    c = PixelCanvas(24, 18)
    c.rect(5, 11, 2, 6, "dk4")
    c.rect(17, 11, 2, 6, "dk4")
    c.rect(11, 12, 2, 5, "dk5")
    c.ellipse(12.0, 9.8, 10.2, 3.6, "dk3")
    c.ellipse(12.0, 9.0, 10.0, 3.2, "dk2")
    c.ellipse(10.8, 8.2, 7.2, 1.8, "dk1")
    c.rect(10, 5, 4, 4, "pt2")
    c.hline(9, 14, 5, "pt1")
    _draw_leaf(c, 12, 5, -135, 4.2, 1.8)
    _draw_leaf(c, 12, 5, -45, 4.2, 1.8)
    _draw_leaf(c, 12, 4, -90, 4.2, 1.8)
    c.auto_outline("O")
    return c


def build_plant_pot(size: str) -> PixelCanvas:
    """Botanical houseplants sized cleanly for 256x112 rooms."""
    if size == "small":
        c = PixelCanvas(20, 26)
        c.rect(6, 17, 8, 7, "pt2")
        c.rect(5, 16, 10, 2, "pt1")
        c.vline(13, 18, 23, "pt3")
        c.hline(7, 12, 17, "soil")
        c.line(10, 16, 10, 9, "lf4")
        for x0, y0, ang, ln, wd in [
            (9, 15, -150, 7.0, 2.5), (11, 15, -30, 7.0, 2.5),
            (9, 12, -130, 7.5, 2.6), (11, 12, -50, 7.5, 2.6),
            (10, 12, -90, 8.5, 2.8),
        ]:
            _draw_leaf(c, x0, y0, ang, ln, wd)
        c.auto_outline("O")
        return c

    if size == "monstera":
        c = PixelCanvas(28, 42)
        c.rect(9, 30, 10, 10, "pt2")
        c.rect(8, 28, 12, 3, "pt1")
        c.vline(18, 30, 39, "pt3")
        c.hline(10, 17, 29, "soil")
        for x0, y0, x1, y1 in [(14, 28, 14, 12), (14, 27, 8, 18), (14, 27, 20, 18)]:
            c.line(x0, y0, x1, y1, "lf4")
        for x0, y0, ang, ln, wd, notch in [
            (9, 23, -158, 8.2, 3.0, False), (19, 23, -22, 8.2, 3.0, False),
            (10, 18, -138, 9.8, 3.4, True), (18, 18, -42, 9.8, 3.4, True),
            (12, 14, -112, 10.5, 3.6, True), (16, 14, -68, 10.5, 3.6, True),
            (14, 14, -90, 11.2, 3.8, True),
        ]:
            _draw_leaf(c, x0, y0, ang, ln, wd, notch=notch)
        c.auto_outline("O")
        return c

    # 'large' 1F bottom-right leafy plant (26x38)
    c = PixelCanvas(26, 38)
    c.rect(8, 26, 10, 10, "pt2")
    c.rect(7, 24, 12, 3, "pt1")
    c.vline(17, 26, 35, "pt3")
    c.hline(9, 16, 25, "soil")
    for x0, y0, x1, y1 in [(13, 24, 13, 10), (13, 23, 7, 16), (13, 23, 19, 16)]:
        c.line(x0, y0, x1, y1, "lf4")
    for x0, y0, ang, ln, wd in [
        (9, 21, -158, 8.0, 2.8), (17, 21, -22, 8.0, 2.8),
        (9, 17, -140, 8.8, 3.2), (17, 17, -40, 8.8, 3.2),
        (11, 13, -115, 9.2, 3.2), (15, 13, -65, 9.2, 3.2),
        (13, 12, -90, 9.8, 3.4),
    ]:
        _draw_leaf(c, x0, y0, ang, ln, wd)
    c.auto_outline("O")
    return c


def build_sill_plant() -> PixelCanvas:
    c = PixelCanvas(14, 16)
    c.rect(4, 10, 6, 5, "pt2")
    c.rect(3, 9, 8, 2, "pt1")
    c.vline(9, 11, 14, "pt3")
    for ang, ln in [(-148, 5.5), (-32, 5.5), (-112, 6.0), (-68, 6.0), (-90, 6.2)]:
        _draw_leaf(c, 7, 9, ang, ln, 2.0)
    c.auto_outline("O")
    return c


def build_cat_on_rug() -> PixelCanvas:
    """34x20 braided oval cream rug with plump sleeping orange tabby cat (NO text!)."""
    c = PixelCanvas(34, 20)
    c.ellipse(17.0, 14.5, 15.5, 4.4, "rg3")
    c.ellipse(17.0, 14.0, 14.5, 3.8, "rg2")
    c.ellipse(16.5, 13.8, 12.2, 2.8, "rg1")
    c.ellipse(16.5, 13.8, 8.2, 1.6, "rg2")
    # Curled ginger tabby body
    c.ellipse(18.5, 11.4, 7.6, 3.8, "ct2")
    c.ellipse(17.8, 10.0, 5.6, 2.2, "ct1")
    for sx in (15, 18, 21, 24):
        c.vline(sx, 8, 11, "ct3")
        c.px(sx + 1, 9, "ct4")
    # Tail & cream tip
    c.rect(17, 13, 9, 2, "ct2")
    c.hline(18, 24, 13, "ct1")
    c.px(20, 14, "ct4")
    c.px(23, 14, "ct4")
    c.rect(25, 13, 2, 2, "ctB")
    # Cute round resting head + pointy ears + closed eyes + cream paws
    c.ellipse(10.5, 11.4, 4.2, 3.2, "ct2")
    c.ellipse(10.2, 10.4, 2.6, 1.8, "ct1")
    c.rect(7, 6, 2, 3, "ct2")
    c.px(8, 7, "sb")
    c.rect(12, 6, 2, 3, "ct2")
    c.px(13, 7, "sb")
    c.px(10, 8, "ct4")
    c.hline(8, 9, 11, "O")
    c.hline(11, 12, 11, "O")
    c.px(10, 12, "sb")
    c.rect(8, 14, 5, 2, "ctB")
    c.auto_outline("O")
    # Tiny floating sleep bubbles (NO text letters!)
    c.rect(20, 4, 2, 2, "w")
    c.rect(23, 2, 2, 1, "w")
    return c


def build_bookcase(variant: str) -> PixelCanvas:
    if variant == "1f":
        # 36x48 oak bookcase with lighter inner wood back (dk3) & top plant resting cleanly on top plank
        c = PixelCanvas(36, 48)
        c.rect(2, 11, 32, 35, "dk2")
        c.hline(3, 32, 11, "dk1")
        c.hline(3, 32, 12, "dk1")
        c.vline(2, 11, 45, "dk2")
        c.vline(33, 11, 45, "dk4")
        book_colors = ["bkR", "bkB", "bkY", "bkG", "bkP", "bkO", "bkT", "bkC"]
        for shelf_idx, sy in enumerate((14, 24, 34)):
            c.rect(4, sy, 28, 8, "dk3")
            c.hline(4, 31, sy + 8, "dk2")
            c.hline(4, 31, sy + 9, "dk4")
            bx = 5
            bi = shelf_idx * 3
            while bx < 29:
                bw = 3 if (bi % 3 != 0) else 4
                bh = 6 + (bi % 2)
                col = book_colors[bi % len(book_colors)]
                if bx + bw <= 31:
                    c.rect(bx, sy + 8 - bh, bw, bh, col)
                    c.hline(bx, bx + bw - 1, sy + 9 - bh, "w")
                bx += bw + (1 if bi % 4 == 2 else 0)
                bi += 1
        # Compact tabletop plant sitting squarely ON top plank (y=0..10, pot base y=10!)
        top_p = PixelCanvas(14, 12)
        top_p.rect(4, 7, 6, 4, "pt2")
        top_p.rect(3, 6, 8, 2, "pt1")
        top_p.vline(9, 8, 10, "pt3")
        for ang, ln in [(-145, 4.5), (-35, 4.5), (-110, 5.2), (-70, 5.2), (-90, 5.2)]:
            _draw_leaf(top_p, 7, 6, ang, ln, 1.8)
        top_p.auto_outline("O")
        c.blit(top_p, 11, 0)
        c.auto_outline("O")
        return c

    # 2F tall walnut bookcase (38x56) with globe + trailing pothos ivy, leaving room for filing cabinet!
    c = PixelCanvas(38, 56)
    c.rect(2, 10, 32, 44, "wn2")
    c.hline(3, 32, 10, "wn1")
    c.vline(2, 10, 53, "wn1")
    c.vline(33, 10, 53, "wn4")
    book_colors = ["bkB", "bkR", "bkY", "bkP", "bkG", "bkO", "bkT", "bkC"]
    for shelf_idx, sy in enumerate((13, 23, 33)):
        c.rect(4, sy, 28, 8, "wn5")
        c.hline(4, 31, sy + 8, "wn1")
        c.hline(4, 31, sy + 9, "wn4")
        max_x = 20 if shelf_idx == 0 else 29
        bx = 5
        bi = shelf_idx * 5 + 1
        while bx < max_x:
            bw = 3
            bh = 6 + (bi % 2)
            col = book_colors[bi % len(book_colors)]
            if bx + bw <= max_x + 1:
                c.rect(bx, sy + 8 - bh, bw, bh, col)
                c.hline(bx, bx + bw - 1, sy + 9 - bh, "w")
            bx += bw + (1 if bi % 4 == 0 else 0)
            bi += 1
    # Terrestrial globe on top-right shelf
    c.ellipse(26.5, 16.5, 3.4, 3.4, "sky2")
    c.ellipse(25.8, 15.8, 1.9, 1.9, "lf2")
    c.hline(24, 29, 20, "brs2")
    # Twin lower walnut cabinet doors
    c.box(5, 44, 12, 8, "wn4", "wn3")
    c.box(19, 44, 12, 8, "wn4", "wn3")
    c.px(15, 48, "brs1")
    c.px(21, 48, "brs1")
    # Cascading botanical ivy from top-right
    c.line(27, 8, 33, 18, "lf4")
    c.line(33, 18, 31, 29, "lf4")
    for x0, y0, ang, ln, wd in [
        (24, 9, -135, 5.0, 2.2), (28, 8, -90, 5.2, 2.2), (31, 10, -30, 5.0, 2.2),
        (30, 14, 45, 4.6, 2.0), (34, 16, 30, 4.4, 2.0),
        (32, 21, 125, 4.4, 2.0), (34, 24, 65, 4.0, 1.9), (31, 29, 95, 4.0, 1.9),
    ]:
        _draw_leaf(c, x0, y0, ang, ln, wd)
    c.auto_outline("O")
    return c


def build_filing_cabinet() -> PixelCanvas:
    c = PixelCanvas(13, 24)
    c.rect(2, 2, 9, 20, "wn2")
    c.hline(3, 9, 2, "wn1")
    for dy in (4, 10, 16):
        c.box(3, dy, 7, 5, "wn4", "wn3")
        c.hline(5, 7, dy + 2, "brs2")
    c.auto_outline("O")
    return c


def build_easel_whiteboard() -> PixelCanvas:
    """28x44 A-frame easel whiteboard (notes drawn dynamically on top!)."""
    c = PixelCanvas(28, 44)
    c.line(6, 32, 3, 41, "ch2")
    c.line(7, 32, 4, 41, "ch3")
    c.line(21, 32, 24, 41, "ch2")
    c.line(22, 32, 25, 41, "ch3")
    c.hline(5, 22, 38, "ch3")
    c.rect(2, 3, 24, 29, "ch2")
    c.hline(3, 24, 3, "ch1")
    c.rect(4, 5, 20, 25, "wl1")
    c.hline(4, 23, 5, "g")
    c.rect(2, 31, 24, 2, "ch1")
    c.hline(5, 8, 30, "bkR")
    c.hline(11, 14, 30, "bkB")
    c.hline(17, 20, 30, "ch4")
    c.auto_outline("O")
    return c


def build_kanban_board() -> PixelCanvas:
    c = PixelCanvas(28, 22)
    c.rect(1, 1, 26, 20, "dk2")
    c.hline(2, 25, 1, "dk1")
    c.rect(3, 3, 22, 16, "wl1")
    c.rect(4, 4, 20, 2, "g")
    c.rect(4, 8, 4, 4, "mu1")
    c.rect(4, 13, 4, 4, "mu2")
    c.rect(9, 8, 4, 4, "cN1")
    c.rect(9, 13, 4, 4, "cL1")
    c.rect(14, 8, 4, 4, "sf1")
    c.rect(14, 13, 4, 4, "bg1")
    c.rect(19, 8, 4, 4, "bb1")
    c.auto_outline("O")
    return c


def build_wall_clock() -> PixelCanvas:
    c = PixelCanvas(14, 14)
    c.ellipse(7.0, 7.0, 5.8, 5.8, "dk4")
    c.ellipse(7.0, 7.0, 4.6, 4.6, "w")
    c.ellipse(6.6, 6.6, 3.8, 3.8, "wl1")
    c.px(7, 3, "O")
    c.px(7, 11, "O")
    c.px(3, 7, "O")
    c.px(11, 7, "O")
    c.vline(7, 4, 7, "O")
    c.hline(7, 10, 7, "O")
    c.px(7, 7, "bkR")
    c.auto_outline("O")
    return c


def build_sunset_painting() -> PixelCanvas:
    c = PixelCanvas(18, 22)
    c.rect(1, 1, 16, 20, "dk2")
    c.hline(2, 15, 1, "dk1")
    c.rect(3, 3, 12, 5, "sn1")
    c.rect(3, 8, 12, 4, "sn2")
    c.rect(3, 12, 12, 3, "sn3")
    c.ellipse(10.5, 8.0, 2.2, 2.2, "glow")
    for x in range(3, 15):
        h1 = 15 - max(0, 5 - abs(x - 6))
        h2 = 16 - max(0, 5 - abs(x - 11))
        for y in range(min(h1, h2), 19):
            c.px(x, y, "sn4" if y < 16 else "sn5")
    c.auto_outline("O")
    out = PixelCanvas(16, 25)
    for x in range(14):
        src_x = int(x * 18 / 14)
        dy = int((14 - x) * 0.22)
        for y in range(22):
            tok = c.get(src_x, y)
            if tok != ".":
                out.px(x + 1, y + dy, tok)
    return out


def build_elevator_door() -> PixelCanvas:
    """22x46 warm oak-and-brass architectural elevator door aligned identically across floors."""
    c = PixelCanvas(22, 46)
    c.rect(6, 1, 10, 4, "wn3")
    c.hline(7, 14, 1, "brs2")
    c.rect(8, 2, 6, 2, "glow")
    c.rect(2, 5, 18, 40, "wn2")
    c.hline(3, 18, 5, "wn1")
    c.vline(2, 5, 44, "wn1")
    c.vline(19, 5, 44, "wn4")
    c.box(4, 7, 14, 38, "brs3", "brs2")
    c.rect(5, 8, 6, 36, "dk3")
    c.rect(11, 8, 6, 36, "dk3")
    c.box(6, 10, 4, 14, "dk4", "dk2")
    c.box(12, 10, 4, 14, "dk4", "dk2")
    c.box(6, 27, 4, 14, "dk4", "dk2")
    c.box(12, 27, 4, 14, "dk4", "dk2")
    c.vline(10, 8, 43, "wn5")
    c.vline(11, 8, 43, "wn4")
    c.vline(9, 22, 27, "brs1")
    c.vline(12, 22, 27, "brs1")
    c.rect(0, 23, 2, 5, "brs2")
    c.px(1, 24, "glow")
    c.auto_outline("O")
    return c


def build_roof_planter() -> PixelCanvas:
    c = PixelCanvas(30, 14)
    for lx, ang, ln in [
        (8, -135, 5.5), (12, -95, 6.2), (16, -85, 6.2), (20, -60, 5.8), (22, -40, 5.2),
    ]:
        _draw_leaf(c, lx, 8, ang, ln, 2.3)
    for fx, fy, col in [(8, 4, "mu1"), (15, 3, "cN1"), (21, 5, "mu1")]:
        c.px(fx, fy, col)
    c.rect(2, 7, 26, 6, "wf2")
    c.hline(3, 26, 7, "wf1")
    c.hline(2, 27, 10, "wf3")
    c.hline(2, 27, 12, "wf4")
    c.auto_outline("O")
    return c


def build_roof_skylight() -> PixelCanvas:
    c = PixelCanvas(38, 10)
    c.rect(2, 3, 34, 6, "wf3")
    c.hline(4, 33, 1, "wf2")
    c.rect(4, 2, 30, 6, "sky2")
    c.hline(5, 32, 2, "sky3")
    for mx in (12, 19, 26):
        c.vline(mx, 2, 7, "wf2")
    c.line(6, 6, 9, 3, "cld1")
    c.line(14, 6, 17, 3, "cld1")
    c.line(22, 6, 25, 3, "cld1")
    c.hline(2, 35, 8, "wf4")
    c.auto_outline("O")
    return c


def build_ground_bush() -> PixelCanvas:
    c = PixelCanvas(24, 12)
    for lx, ly, ang, ln, wd in [
        (8, 9, -150, 6.2, 2.5), (11, 9, -110, 7.2, 2.8),
        (13, 9, -75, 7.2, 2.8), (16, 9, -35, 6.2, 2.5),
    ]:
        _draw_leaf(c, lx, ly, ang, ln, wd)
    c.px(8, 5, "mu1")
    c.px(16, 5, "cN1")
    c.auto_outline("O")
    return c


def build_layouts() -> dict[str, object]:
    """Exact anchors and placement coordinates for 256x112 floors, 256x24 roof, 256x16 ground."""
    anchors = {
        "regularSeats": [
            # Seat 0 (Back-left, L2 facing right) — plate x=64 (25.0%), y=59
            {
                "hit": {"x": 32, "y": 24, "width": 64, "height": 44},
                "plate": {"x": 64, "y": 59},
                "desk": {"x": 72, "y": 49},
            },
            # Seat 1 (Back-center, empty in reference) — plate x=133 (52.0%), y=59
            {
                "hit": {"x": 100, "y": 24, "width": 60, "height": 44},
                "plate": {"x": 133, "y": 59},
                "desk": {"x": 134, "y": 49},
            },
            # Seat 2 (Back-right, D1 facing left) — plate x=200 (78.1%), y=59
            {
                "hit": {"x": 168, "y": 24, "width": 62, "height": 44},
                "plate": {"x": 200, "y": 59},
                "desk": {"x": 192, "y": 49},
            },
            # Seat 3 (Front-left, N1 facing right) — plate x=96 (37.5%), y=97
            {
                "hit": {"x": 66, "y": 60, "width": 66, "height": 46},
                "plate": {"x": 96, "y": 97},
                "desk": {"x": 106, "y": 86},
            },
            # Seat 4 (Front-right, E1 facing left) — plate x=169 (66.0%), y=97
            {
                "hit": {"x": 138, "y": 60, "width": 64, "height": 46},
                "plate": {"x": 169, "y": 97},
                "desk": {"x": 164, "y": 86},
            },
        ],
        "commanderSeat": {
            "hit": {"x": 84, "y": 24, "width": 104, "height": 74},
            "plate": {"x": 136, "y": 84},
            "desk": {"x": 136, "y": 60},
        },
        "commanderBoard": {"x": 202, "y": 38, "width": 28, "height": 44},
        "floorLabel": {"x": 10, "y": 9},
        "elevator": {"x": 240, "y": 38},
    }

    regular_seats_draw = [
        # Seat 0: chair & L2 on left facing right, desk on right
        {
            "facing": "right",
            "chairX": 33, "chairY": 38,
            "personX": 33, "personY": 25,
            "deskX": 47, "deskY": 46,
            "monitorX": 68, "monitorY": 35,
            "keyboardX": 55, "keyboardY": 48,
            "prop": "mug", "propX": 89, "propY": 44,
        },
        # Seat 1: back-center (empty -> rear chair clear of sill plant; occupied -> faces right)
        {
            "facing": "right",
            "emptyChairX": 105, "emptyChairY": 39,
            "chairX": 96, "chairY": 38,
            "personX": 96, "personY": 25,
            "deskX": 107, "deskY": 46,
            "monitorX": 129, "monitorY": 35,
            "keyboardX": 115, "keyboardY": 48,
            "prop": "penCup", "propX": 149, "propY": 43,
        },
        # Seat 2: desk left, chair & D1 on right facing left
        {
            "facing": "left",
            "chairX": 208, "chairY": 38,
            "personX": 201, "personY": 25,
            "deskX": 168, "deskY": 46,
            "monitorX": 176, "monitorY": 35,
            "keyboardX": 197, "keyboardY": 48,
            "prop": "mug", "propX": 170, "propY": 44,
        },
        # Seat 3: front-left, chair & N1 facing right
        {
            "facing": "right",
            "chairX": 66, "chairY": 75,
            "personX": 66, "personY": 62,
            "deskX": 80, "deskY": 83,
            "monitorX": 101, "monitorY": 72,
            "keyboardX": 88, "keyboardY": 85,
            "prop": "mug", "propX": 122, "propY": 81,
        },
        # Seat 4: front-right, desk left, chair & E1 facing left
        {
            "facing": "left",
            "chairX": 180, "chairY": 75,
            "personX": 173, "personY": 62,
            "deskX": 139, "deskY": 83,
            "monitorX": 147, "monitorY": 72,
            "keyboardX": 168, "keyboardY": 85,
            "prop": "penCup", "propX": 141, "propY": 80,
        },
    ]

    return {
        "artVersion": "m1-1-v2",
        "anchors": anchors,
        "regularSeatsDraw": regular_seats_draw,
        "commanderDraw": {
            "chairX": 120, "chairY": 30,
            "personX": 120, "personY": 26,
            "deskX": 84, "deskY": 58,
            "monitorLeftX": 95, "monitorLeftY": 43,
            "monitorRightX": 151, "monitorRightY": 43,
            "keyboardX": 130, "keyboardY": 59,
            "foldersX": 86, "foldersY": 54,
            "mugX": 118, "mugY": 54,
            "lampX": 172, "lampY": 36,
            "penCupX": 170, "penCupY": 53,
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
        "sofa1f": build_sofa(36, 24).encode(),
        "sofa2f": build_sofa(34, 26).encode(),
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
        "paintingSkew": build_sunset_painting().encode(),
        "elevatorDoor": build_elevator_door().encode(),
        "roofPlanter": build_roof_planter().encode(),
        "roofSkylight": build_roof_skylight().encode(),
        "groundBush": build_ground_bush().encode(),
    }

    (out_dir / "scene-sprites.json").write_text(
        json.dumps({"artVersion": "m1-1-v2", "sprites": sprites}, separators=(",", ":")) + "\n",
        encoding="utf-8",
    )
    (out_dir / "scene-layouts.json").write_text(
        json.dumps(build_layouts(), indent=2) + "\n",
        encoding="utf-8",
    )
    print(f"Generated scene-sprites.json m1-1-v1 ({len(sprites)} sprites)")


if __name__ == "__main__":
    generate_all(Path(__file__).resolve().parents[3])
