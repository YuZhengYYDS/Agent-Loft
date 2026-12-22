"""M3 deterministic regular-floor decor variant sprites (1F, 2F, 3F, 4F+).

Generates original 16-bit pixel art variants for:
  - 3 additional skewed wall paintings (coastal wave, botanical study, autumn grove)
  - 3 additional 52x68 bookcases (distinct book palettes + globe/trophy/teapot top decor)
  - 2 additional plant types (tall snake plant, cactus/succulent pair)
  - 2 bottom-right corner pieces replacing 1F cat on 2F+ (standing floor lamp, blueprint basket)
  - 2 additional sofa colorways (terracotta + cream pillow, sage + lavender pillow)
  - 3 additional kanban note arrangements
"""

from __future__ import annotations

import math
from pixel_canvas import PixelCanvas


def _draw_leaf(
    c: PixelCanvas, x0: float, y0: float, angle_deg: float, length: float, width: float
) -> None:
    rad = math.radians(angle_deg)
    ca, sa = math.cos(rad), math.sin(rad)
    steps = max(12, int(length * 3))
    for i in range(steps + 1):
        t = i / steps
        r = width * math.sin(math.pi * (t**0.78))
        cx = x0 + ca * (t * length)
        cy = y0 + sa * (t * length)
        for s in range(-int(r) - 1, int(r) + 2):
            if abs(s) <= r + 0.15:
                px = int(round(cx - sa * s))
                py = int(round(cy + ca * s))
                if abs(s) <= 0.45 and 0.12 < t < 0.85:
                    tok = "lf4"
                elif s < -r * 0.25 or t > 0.72:
                    tok = "lf1"
                elif s > r * 0.4:
                    tok = "lf3"
                else:
                    tok = "lf2"
                c.px(px, py, tok)


def _skew_painting(c: PixelCanvas) -> PixelCanvas:
    out = PixelCanvas(22, 36)
    for x in range(20):
        src_x = int(x * 24 / 20)
        dy = int((20 - x) * 0.22)
        for y in range(32):
            tok = c.get(src_x, y)
            if tok != ".":
                out.px(x + 1, y + dy, tok)
    return out


def build_painting_variant(kind: str) -> PixelCanvas:
    c = PixelCanvas(24, 32)
    c.rect(1, 2, 22, 28, "dk2")
    c.hline(2, 21, 2, "dk1")
    c.hline(2, 21, 29, "dk4")
    if kind == "wave":
        c.rect(3, 4, 18, 10, "sky2")
        c.rect(3, 14, 18, 4, "sky3")
        c.ellipse(7.5, 8.5, 2.6, 2.6, "glow")
        c.rect(3, 18, 18, 10, "cBlu2")
        c.rect(3, 23, 18, 5, "cNvy2")
        for wx in range(4, 20, 4):
            c.hline(wx, wx + 2, 19 + (wx % 2), "w")
            c.hline(wx - 1, wx + 1, 22, "sky3")
    elif kind == "botanical":
        c.rect(3, 4, 18, 24, "wl1")
        c.box(4, 5, 16, 22, "wl3", "wl1")
        c.line(12, 25, 12, 9, "lf4")
        _draw_leaf(c, 12, 20, -145, 7.0, 2.6)
        _draw_leaf(c, 12, 18, -35, 7.0, 2.6)
        _draw_leaf(c, 12, 14, -135, 6.8, 2.5)
        _draw_leaf(c, 12, 13, -45, 6.8, 2.5)
        _draw_leaf(c, 12, 11, -90, 6.5, 2.4)
    else:  # autumn
        c.rect(3, 4, 18, 12, "mu1")
        c.rect(3, 16, 18, 12, "cRus3")
        c.ellipse(8.0, 14.0, 4.5, 5.2, "cRus2")
        c.ellipse(7.0, 12.5, 2.4, 2.6, "cE1")
        c.ellipse(16.0, 15.0, 4.4, 5.0, "cRed2")
        c.ellipse(15.0, 13.5, 2.2, 2.4, "cRus1")
        c.vline(8, 19, 26, "wn4")
        c.vline(16, 20, 26, "wn4")
    c.auto_outline("O")
    return _skew_painting(c)


def build_bookcase_variant(variant: int) -> PixelCanvas:
    """52x68 oak bookcase with varied book palettes and unique top-plank ornaments."""
    c = PixelCanvas(52, 68)
    c.rect(2, 14, 48, 52, "dk3")
    c.hline(3, 48, 14, "dk1")
    c.hline(3, 48, 15, "dk2")
    c.vline(2, 14, 65, "dk2")
    c.vline(49, 14, 65, "dk4")

    palettes = {
        2: ["bkB", "bkT", "bkC", "cNvy1", "bkG", "bkB", "bkP", "bkC"],
        3: ["bkO", "bkY", "bkR", "cRus2", "bkC", "bkG", "bkO", "bkY"],
        4: ["bkP", "cL1", "cN1", "bkC", "bkT", "bkB", "cPlm1", "bkY"],
    }
    book_colors = palettes.get(variant, palettes[2])
    for shelf_idx, sy in enumerate((17, 29, 41, 53)):
        c.rect(5, sy, 42, 9, "dk3")
        c.hline(5, 46, sy + 9, "dk2")
        c.hline(5, 46, sy + 10, "dk4")
        bx = 6
        bi = shelf_idx * 4 + variant
        while bx < 43:
            bw = 3 if (bi % 3 != 0) else 4
            bh = 7 + ((bi + variant) % 2)
            col = book_colors[bi % len(book_colors)]
            if bx + bw <= 46:
                c.rect(bx, sy + 9 - bh, bw, bh, col)
                c.hline(bx, bx + bw - 1, sy + 10 - bh, "w")
            bx += bw + (1 if (bi + shelf_idx) % 4 == 1 else 0)
            bi += 1

    # Unique top-plank ornaments sitting cleanly at y=1..13 (zero book overlap!)
    if variant == 2:
        # Mini globe + tiny ceramic succulent
        globe = PixelCanvas(16, 15)
        globe.ellipse(8.0, 6.0, 4.2, 4.2, "sky2")
        globe.ellipse(7.0, 5.2, 2.2, 2.2, "lf2")
        globe.px(9, 7, "lf1")
        globe.vline(8, 10, 12, "brs3")
        globe.hline(5, 11, 13, "brs2")
        globe.auto_outline("O")
        c.blit(globe, 12, 0)
        succ = PixelCanvas(12, 10)
        succ.rect(3, 5, 6, 4, "cCrm2"); succ.hline(3, 8, 5, "cCrm1")
        succ.ellipse(6.0, 3.8, 3.2, 2.2, "lf2"); succ.px(5, 3, "lf1")
        succ.auto_outline("O")
        c.blit(succ, 31, 4)
    elif variant == 3:
        # Golden team trophy + miniature bonsai
        trophy = PixelCanvas(14, 15)
        trophy.rect(4, 3, 6, 6, "brs2"); trophy.hline(5, 8, 3, "brs1")
        trophy.px(3, 5, "brs2"); trophy.px(10, 5, "brs2")
        trophy.rect(6, 9, 2, 3, "brs3"); trophy.rect(4, 12, 6, 2, "wn3")
        trophy.auto_outline("O")
        c.blit(trophy, 10, 0)
        bonsai = PixelCanvas(18, 15)
        bonsai.rect(5, 10, 8, 4, "cNvy2"); bonsai.hline(4, 13, 10, "cNvy1")
        bonsai.line(9, 10, 7, 6, "wn3"); bonsai.line(9, 9, 12, 6, "wn3")
        bonsai.ellipse(7.0, 5.0, 3.8, 2.4, "lf2"); bonsai.ellipse(11.5, 5.6, 3.4, 2.0, "lf2")
        bonsai.hline(5, 8, 4, "lf1"); bonsai.hline(10, 12, 5, "lf1")
        bonsai.auto_outline("O")
        c.blit(bonsai, 26, 0)
    else:
        # Cozy ivory teapot + cup + stacked art books
        pot = PixelCanvas(16, 14)
        pot.ellipse(8.0, 8.2, 4.4, 3.8, "cCrm2"); pot.ellipse(7.0, 7.0, 2.2, 1.8, "cCrm1")
        pot.hline(6, 10, 4, "cPlm2"); pot.px(8, 3, "cPlm1")
        pot.line(12, 7, 14, 5, "cCrm2"); pot.box(2, 6, 3, 4, "cCrm3")
        pot.auto_outline("O")
        c.blit(pot, 11, 1)
        stk = PixelCanvas(16, 10)
        stk.rect(2, 6, 12, 3, "cR2"); stk.hline(3, 12, 6, "cR1")
        stk.rect(3, 3, 10, 3, "cD2"); stk.hline(4, 11, 3, "cD1")
        stk.auto_outline("O")
        c.blit(stk, 29, 4)

    c.auto_outline("O")
    return c


def build_plant_snake() -> PixelCanvas:
    """38x54 tall upright striped snake plant in warm cream ceramic pot (2F/4F right corner)."""
    c = PixelCanvas(38, 54)
    c.rect(12, 37, 14, 15, "cCrm2")
    c.rect(10, 35, 18, 3, "cCrm1")
    c.vline(25, 38, 51, "cCrm3")
    c.hline(12, 25, 51, "cCrm4")
    c.hline(12, 25, 42, "cD2")
    c.hline(12, 25, 43, "cD3")
    c.hline(13, 24, 37, "soil")

    blades = [
        (14, 36, 10, 12, 3),
        (16, 36, 14, 7, 4),
        (19, 36, 19, 4, 4),
        (22, 36, 24, 8, 4),
        (24, 36, 28, 13, 3),
    ]
    for x0, y0, x1, y1, bw in blades:
        steps = y0 - y1
        for i in range(steps + 1):
            t = i / max(1, steps)
            cx = x0 + (x1 - x0) * t
            cy = y0 - i
            hw = max(0.5, (bw * 0.5) * (1.0 - t * 0.72))
            for dx in range(-int(hw) - 1, int(hw) + 2):
                if abs(dx) <= hw:
                    px = int(round(cx + dx))
                    if abs(dx) >= hw - 0.65:
                        tok = "lf1"
                    elif (cy // 3) % 2 == 0:
                        tok = "lf2"
                    else:
                        tok = "lf3"
                    c.px(px, cy, tok)
    c.auto_outline("O")
    return c


def build_plant_cactus_small() -> PixelCanvas:
    """28x36 ribbed sage cactus with coral blossom + companion succulent (2F/3F left corner)."""
    c = PixelCanvas(28, 36)
    c.rect(8, 25, 12, 9, "pt2")
    c.rect(7, 23, 14, 3, "pt1")
    c.vline(19, 25, 33, "pt3")
    c.hline(8, 19, 33, "pt4")
    c.hline(9, 18, 24, "soil")
    # Main columnar cactus
    c.rounded_rect(11, 7, 7, 17, "lf2")
    c.vline(12, 9, 22, "lf1")
    c.vline(14, 8, 23, "lf3")
    c.vline(16, 9, 22, "lf3")
    # Left & right cute cactus arms
    c.rounded_rect(6, 13, 5, 6, "lf2"); c.hline(7, 10, 17, "lf3")
    c.rounded_rect(18, 11, 5, 6, "lf2"); c.hline(18, 21, 15, "lf3")
    # Tiny coral flower on crown
    c.rect(13, 4, 3, 3, "cN1"); c.px(14, 5, "gold1")
    c.auto_outline("O")
    return c


def build_floor_lamp() -> PixelCanvas:
    """26x48 cozy brass-and-walnut standing floor lamp with cream pleated shade (2F/4F corner)."""
    c = PixelCanvas(26, 48)
    # Weighted circular walnut base
    c.ellipse(13.0, 44.0, 7.2, 2.6, "wn3")
    c.ellipse(12.5, 43.2, 5.8, 1.8, "wn2")
    c.hline(10, 15, 42, "brs2")
    # Slender brass pole
    c.rect(12, 18, 2, 25, "brs2")
    c.vline(12, 18, 42, "brs1")
    c.vline(14, 18, 42, "brs3")
    # Warm pleated cream-amber lampshade (trapezoid)
    for dy in range(13):
        hw = 5 + (dy * 4) // 12
        y = 5 + dy
        c.hline(13 - hw, 13 + hw, y, "wl1" if dy < 9 else "by1")
        c.px(13 - hw, y, "wl3")
        c.px(13 + hw, y, "by3")
        if dy % 4 == 0:
            c.px(13 - hw // 2, y, "wl2")
            c.px(13 + hw // 2, y, "wl2")
    c.hline(8, 18, 5, "brs2")
    c.hline(4, 22, 17, "brs3")
    c.px(13, 3, "brs1")
    c.px(13, 4, "brs2")
    c.auto_outline("O")
    return c


def build_blueprint_basket() -> PixelCanvas:
    """44x26 braided mat + cozy wicker basket with rolled blueprints & throw pillow (3F corner)."""
    c = PixelCanvas(44, 26)
    c.ellipse(22.0, 19.2, 19.5, 5.4, "rg3")
    c.ellipse(21.5, 18.4, 18.0, 4.4, "rg2")
    c.ellipse(21.0, 18.0, 15.0, 3.2, "rg1")
    # Rolled architectural blueprints poking out of basket
    c.rect(13, 4, 4, 12, "sky3"); c.vline(16, 4, 15, "sky2"); c.hline(13, 16, 4, "w")
    c.rect(18, 2, 4, 14, "cCrm1"); c.vline(21, 2, 15, "cCrm3"); c.hline(18, 21, 2, "cBlu2")
    c.rect(23, 5, 4, 11, "cL1"); c.vline(26, 5, 15, "cL2"); c.hline(23, 26, 5, "w")
    # Woven wicker basket
    c.rect(11, 10, 19, 11, "dk3")
    c.hline(10, 30, 10, "dk1"); c.hline(10, 30, 11, "dk2")
    for by in (13, 16, 19):
        c.hline(11, 29, by, "dk4")
    for bx in range(13, 29, 3):
        c.vline(bx, 11, 20, "dk2")
    # Cozy mustard rolled cushion tucked beside basket
    c.rounded_rect(28, 14, 9, 7, "mu2")
    c.hline(29, 35, 15, "mu1"); c.hline(29, 35, 19, "mu3")
    c.auto_outline("O")
    return c


def build_sofa_colorway(c1: str, c2: str, c3: str, c4: str, p1: str, p2: str, p3: str) -> PixelCanvas:
    """52x32 compact loveseat colorway matching sofa1f geometry."""
    c = PixelCanvas(52, 32)
    c.rect(5, 2, 42, 14, c2); c.hline(7, 44, 2, c1); c.hline(6, 45, 3, c1)
    c.vline(26, 4, 14, c3)
    c.rect(2, 10, 6, 16, c2); c.hline(3, 6, 10, c1); c.vline(7, 11, 25, c3)
    c.rect(44, 10, 6, 16, c2); c.hline(45, 48, 10, c1); c.vline(44, 11, 25, c3)
    c.rect(8, 15, 36, 7, c1); c.hline(8, 43, 19, c2); c.hline(8, 43, 21, c3); c.vline(26, 15, 21, c3)
    c.rect(4, 22, 44, 4, c3); c.hline(4, 47, 25, c4)
    c.rect(6, 26, 3, 4, "wn3"); c.rect(43, 26, 3, 4, "wn3")
    c.rect(12, 9, 10, 9, p2); c.hline(13, 20, 9, p1); c.hline(13, 20, 10, p1)
    c.vline(12, 10, 16, p1); c.hline(13, 21, 17, p3); c.vline(21, 10, 17, p3)
    c.auto_outline("O")
    return c


def build_kanban_variant(variant: int) -> PixelCanvas:
    c = PixelCanvas(38, 30)
    c.rect(1, 1, 36, 28, "dk2"); c.hline(2, 35, 1, "dk1"); c.hline(2, 35, 28, "dk4")
    c.rect(3, 3, 32, 24, "wl1"); c.rect(5, 5, 28, 3, "g")
    layouts = {
        2: [(5, 10, "bb1"), (12, 10, "sf1"), (12, 18, "mu1"), (19, 10, "cL1"), (26, 10, "bg1"), (26, 18, "bg1")],
        3: [(5, 10, "cN1"), (5, 18, "mu1"), (12, 10, "mu2"), (19, 10, "bb1"), (19, 18, "sf1"), (26, 10, "cL1")],
        4: [(5, 10, "cL1"), (12, 10, "bg1"), (12, 18, "bb1"), (19, 10, "mu1"), (26, 10, "cN1"), (26, 18, "sf1")],
    }
    for nx, ny, col in layouts.get(variant, layouts[2]):
        c.rect(nx, ny, 6, 6, col)
    c.auto_outline("O")
    return c


def build_m3_variant_sprites() -> dict[str, dict[str, object]]:
    return {
        "paintingWave": build_painting_variant("wave").encode(),
        "paintingBotanical": build_painting_variant("botanical").encode(),
        "paintingAutumn": build_painting_variant("autumn").encode(),
        "bookcaseV2": build_bookcase_variant(2).encode(),
        "bookcaseV3": build_bookcase_variant(3).encode(),
        "bookcaseV4": build_bookcase_variant(4).encode(),
        "plantSnake1f": build_plant_snake().encode(),
        "plantCactusSmall": build_plant_cactus_small().encode(),
        "floorLamp1f": build_floor_lamp().encode(),
        "blueprintBasket1f": build_blueprint_basket().encode(),
        "sofaTerracotta": build_sofa_colorway("cRus1", "cRus2", "cRus3", "cRus4", "cCrm1", "cCrm2", "cCrm3").encode(),
        "sofaSage": build_sofa_colorway("cMnt1", "cMnt2", "cMnt3", "cMnt4", "cL1", "cL2", "cL3").encode(),
        "kanbanV2": build_kanban_variant(2).encode(),
        "kanbanV3": build_kanban_variant(3).encode(),
        "kanbanV4": build_kanban_variant(4).encode(),
    }
