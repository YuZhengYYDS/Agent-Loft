"""Handcrafted 16-bit pixel hair and signature head-accessory layers for all 32 characters.

Each style paints onto an empty PixelCanvas across 4 views:
  - icon (16x16)
  - portrait (32x32, y_off=1; also reused for seated-front 32x40 at y+2!)
  - bust (48x48, y_off=2)
  - seated-right (28x40, facing right; left is mirrored cleanly at runtime)

Every style respects >=2px breathing room on portrait/bust and keeps seated-right
head/brims at x<=21 so raised arms (x=24..26) always have a crisp air gap.
"""

from __future__ import annotations

from pixel_canvas import PixelCanvas


# ===========================================================================
# 1. ICON VIEW (16x16)
# ===========================================================================

def paint_icon_hair(style: str, c: PixelCanvas) -> None:
    if style == "spiky_glasses":
        c.ellipse(8.0, 4.2, 5.2, 2.5, "H2")
        c.px(4, 1, "H2"); c.px(7, 0, "H1"); c.px(8, 0, "H2"); c.px(11, 1, "H2")
        c.rect(2, 4, 2, 5, "H3"); c.rect(12, 4, 2, 5, "H3")
        c.hline(5, 9, 2, "H1"); c.hline(5, 10, 7, "S1")
        c.box(4, 8, 4, 4, "K", "gl1"); c.box(8, 8, 4, 4, "K", "gl1")
        c.px(6, 10, "K"); c.px(9, 10, "K"); c.px(5, 9, "w"); c.px(9, 9, "w")
    elif style == "wavy_headphones":
        c.ellipse(8.0, 5.2, 5.0, 2.6, "H2")
        c.rect(3, 5, 2, 8, "H2"); c.rect(11, 5, 2, 8, "H2")
        c.px(2, 10, "H3"); c.px(13, 10, "H3"); c.hline(5, 10, 4, "H1")
        c.px(5, 7, "H3"); c.px(10, 7, "H3")
        c.hline(5, 10, 2, "A1"); c.px(3, 3, "A1"); c.px(12, 3, "A1")
        c.vline(2, 4, 7, "A2"); c.vline(13, 4, 7, "A2")
        c.rect(1, 7, 2, 4, "A1"); c.rect(13, 7, 2, 4, "A1")
        c.px(1, 10, "A3"); c.px(14, 10, "A3")
    elif style == "fluffy_short":
        c.ellipse(8.0, 5.0, 5.2, 2.8, "H2")
        c.px(5, 2, "H1"); c.px(9, 2, "H2"); c.px(12, 3, "H3")
        c.rect(2, 5, 2, 4, "H3"); c.rect(12, 5, 2, 4, "H3")
        c.px(5, 7, "H2"); c.px(7, 8, "H3"); c.px(10, 7, "H3"); c.hline(5, 9, 3, "H1")
    elif style == "high_bun":
        c.ellipse(8.0, 2.4, 3.0, 1.9, "H2"); c.hline(6, 8, 1, "H1"); c.hline(5, 10, 4, "A1")
        c.ellipse(8.0, 5.8, 5.0, 2.2, "H2")
        c.rect(3, 6, 2, 5, "H3"); c.rect(11, 6, 2, 5, "H3")
        c.px(5, 7, "H2"); c.px(10, 7, "H3"); c.hline(5, 9, 5, "H1")
    elif style == "cap_forward":
        c.rect(3, 7, 2, 4, "H2"); c.rect(11, 7, 2, 4, "H2")
        c.ellipse(8.0, 4.8, 5.2, 2.6, "A2"); c.hline(5, 9, 3, "A1"); c.px(7, 2, "A3")
        c.hline(3, 14, 6, "A2"); c.hline(4, 15, 7, "A3"); c.hline(10, 14, 6, "A1")
    elif style == "pompadour_round":
        c.ellipse(8.5, 3.6, 5.2, 2.6, "H2"); c.rect(5, 1, 7, 3, "H1")
        c.px(12, 2, "H2"); c.rect(3, 5, 2, 4, "H3"); c.rect(11, 5, 2, 4, "H3")
        c.hline(5, 10, 7, "S1")
        c.box(4, 8, 4, 4, "A1", "gl1"); c.box(8, 8, 4, 4, "A1", "gl1")
        c.px(6, 10, "K"); c.px(9, 10, "K")
    elif style == "long_headband":
        c.ellipse(8.0, 5.0, 5.2, 2.4, "H2")
        c.rect(2, 6, 2, 9, "H2"); c.rect(12, 6, 2, 9, "H2")
        c.vline(2, 10, 14, "H3"); c.vline(13, 10, 14, "H3")
        c.hline(4, 11, 4, "A1"); c.hline(5, 10, 5, "A2")
    elif style == "twin_odango":
        c.ellipse(3.2, 3.2, 2.3, 2.1, "H2"); c.px(2, 2, "H1")
        c.ellipse(12.8, 3.2, 2.3, 2.1, "H2"); c.px(12, 2, "H1")
        c.px(5, 4, "A1"); c.px(10, 4, "A1")
        c.ellipse(8.0, 5.6, 4.8, 2.0, "H2"); c.hline(5, 10, 5, "H1")
        c.rect(3, 6, 2, 4, "H3"); c.rect(11, 6, 2, 4, "H3")
    elif style == "asym_bob_clip":
        c.ellipse(8.0, 5.0, 5.2, 2.5, "H2"); c.hline(5, 10, 4, "H1")
        c.rect(2, 5, 3, 9, "H2"); c.vline(2, 8, 13, "H3")
        c.rect(11, 5, 2, 6, "H3"); c.rect(4, 7, 4, 2, "H2")
        c.hline(10, 12, 6, "A1")
    elif style == "sidepart_beard":
        c.ellipse(8.0, 4.8, 4.8, 2.2, "H2"); c.hline(5, 8, 3, "H1"); c.px(10, 5, "S2")
        c.rect(3, 5, 2, 4, "H3"); c.rect(11, 5, 2, 4, "H3")
        c.rect(4, 11, 8, 3, "H3"); c.hline(5, 10, 13, "H4"); c.hline(6, 9, 12, "H2")
        c.hline(7, 8, 11, "o")
    elif style == "knit_beanie":
        c.ellipse(8.0, 1.8, 1.8, 1.3, "A1")
        c.ellipse(8.0, 4.6, 5.2, 2.5, "A2"); c.hline(4, 11, 6, "A3")
        c.px(5, 4, "A1"); c.px(8, 4, "A1"); c.px(11, 4, "A1")
        c.rect(3, 7, 2, 4, "H2"); c.rect(11, 7, 2, 4, "H2")
    elif style == "round_afro":
        c.ellipse(8.0, 5.8, 6.8, 4.8, "H2"); c.ellipse(6.8, 3.8, 3.4, 1.8, "H1")
        c.ellipse(8.0, 9.6, 4.0, 3.6, ".")
    elif style == "long_ponytail":
        c.ellipse(8.0, 5.0, 4.8, 2.2, "H2"); c.hline(5, 9, 4, "H1")
        c.rect(3, 6, 2, 4, "H3"); c.rect(11, 6, 2, 4, "H3")
        c.rect(12, 3, 2, 2, "A1"); c.rect(13, 4, 2, 9, "H2"); c.vline(14, 6, 12, "H3")
    elif style == "sun_visor":
        c.ellipse(8.0, 3.4, 4.2, 2.2, "H2"); c.px(6, 1, "H1"); c.px(9, 1, "H2")
        c.rect(3, 6, 2, 4, "H3"); c.rect(11, 6, 2, 4, "H3")
        c.hline(3, 12, 5, "A2"); c.hline(4, 14, 6, "A1"); c.hline(5, 14, 7, "A3")
    elif style == "twin_braids_low":
        c.ellipse(8.0, 5.0, 5.0, 2.3, "H2"); c.hline(5, 10, 4, "H1")
        c.rect(2, 6, 2, 8, "H2"); c.rect(12, 6, 2, 8, "H2")
        c.px(2, 9, "H3"); c.px(13, 9, "H3"); c.px(2, 12, "A1"); c.px(13, 12, "A1")
    elif style == "wolf_mullet":
        c.ellipse(8.0, 4.6, 5.2, 2.6, "H2"); c.px(4, 2, "H1"); c.px(11, 2, "H2")
        c.rect(2, 5, 2, 7, "H3"); c.rect(12, 5, 2, 7, "H3")
        c.px(1, 11, "H2"); c.px(14, 11, "H2"); c.px(2, 13, "H3"); c.px(13, 13, "H3")
    elif style == "french_beret":
        c.rect(3, 7, 2, 5, "H2"); c.rect(11, 7, 2, 5, "H2")
        c.ellipse(6.8, 4.2, 5.6, 2.4, "A2"); c.ellipse(5.5, 3.2, 2.8, 1.2, "A1")
        c.px(7, 1, "A3"); c.hline(3, 12, 6, "A3")
    elif style == "pixie_cateye":
        c.ellipse(8.0, 5.0, 4.8, 2.1, "H2"); c.hline(5, 9, 4, "H1"); c.px(12, 4, "H1")
        c.rect(3, 6, 2, 3, "H3"); c.rect(11, 6, 2, 3, "H3")
        c.hline(3, 6, 8, "K"); c.hline(9, 12, 8, "K")
        c.box(4, 8, 4, 3, "K", "gl1"); c.box(8, 8, 4, 3, "K", "gl1")
        c.px(5, 9, "K"); c.px(10, 9, "K")
    elif style == "buzz_sunglasses":
        c.ellipse(8.0, 5.4, 4.4, 1.8, "H2"); c.hline(5, 9, 4, "H1")
        c.rect(3, 6, 1, 3, "H3"); c.rect(12, 6, 1, 3, "H3")
        c.rect(4, 8, 4, 3, "sg2"); c.rect(8, 8, 4, 3, "sg2")
        c.px(5, 9, "sg1"); c.px(9, 9, "sg1"); c.hline(3, 12, 8, "K")
    elif style == "curtain_headset":
        c.ellipse(8.0, 5.0, 5.2, 2.4, "H2"); c.rect(3, 6, 2, 5, "H2"); c.rect(11, 6, 2, 5, "H2")
        c.px(7, 6, "S1"); c.px(8, 6, "S1"); c.hline(4, 6, 4, "H1"); c.hline(9, 11, 4, "H1")
        c.vline(2, 4, 10, "A2"); c.rect(1, 8, 2, 3, "A1"); c.hline(2, 6, 11, "A3")
    elif style == "bucket_hat":
        c.rect(3, 8, 2, 5, "H2"); c.rect(11, 8, 2, 5, "H2")
        c.rect(4, 2, 8, 4, "A2"); c.hline(5, 10, 2, "A1")
        c.hline(2, 13, 6, "A2"); c.hline(1, 14, 7, "A3")
    elif style == "pineapple_puff":
        c.ellipse(8.0, 2.5, 4.2, 2.2, "H2"); c.ellipse(7.0, 1.8, 2.2, 1.1, "H1")
        c.hline(5, 10, 5, "A1"); c.rect(3, 6, 2, 4, "H3"); c.rect(11, 6, 2, 4, "H3")
        c.box(4, 8, 4, 4, "K", "gl1"); c.box(8, 8, 4, 4, "K", "gl1")
        c.px(6, 10, "K"); c.px(9, 10, "K")
    elif style == "swept_locs":
        c.ellipse(8.0, 4.8, 5.2, 2.5, "H2")
        c.rect(2, 5, 3, 9, "H2"); c.vline(2, 6, 13, "H3"); c.vline(4, 8, 13, "H3")
        c.rect(11, 5, 2, 6, "H3"); c.hline(5, 10, 3, "H1")
    elif style == "hightop_band":
        c.rect(4, 1, 8, 4, "H2"); c.hline(4, 11, 1, "H1"); c.vline(11, 2, 4, "H3")
        c.hline(4, 11, 5, "A2"); c.hline(4, 11, 6, "A1")
        c.rect(3, 6, 1, 3, "H3"); c.rect(12, 6, 1, 3, "H3")
    elif style == "ribbon_bow":
        c.ellipse(8.0, 5.6, 5.0, 2.2, "H2"); c.rect(2, 6, 2, 7, "H2"); c.rect(12, 6, 2, 7, "H2")
        c.rect(3, 1, 4, 3, "A2"); c.rect(9, 1, 4, 3, "A2"); c.rect(7, 2, 2, 2, "A1")
        c.px(4, 2, "A1"); c.px(11, 2, "A1")
    elif style == "emo_fringe":
        c.ellipse(8.0, 4.8, 5.2, 2.4, "H2"); c.hline(4, 9, 3, "H1")
        c.rect(2, 5, 2, 6, "H3"); c.rect(12, 5, 2, 6, "H3")
        c.rect(8, 6, 4, 5, "H2"); c.px(7, 7, "H2"); c.px(11, 10, "H3")
    elif style == "low_chignon":
        c.ellipse(8.0, 5.2, 4.8, 2.2, "H2"); c.hline(5, 10, 4, "H1")
        c.rect(3, 6, 2, 5, "H3"); c.rect(11, 6, 2, 5, "H3")
        c.ellipse(13.2, 11.5, 2.0, 2.0, "H2"); c.px(12, 10, "A1")
        c.box(4, 8, 4, 4, "A1", "gl1"); c.box(8, 8, 4, 4, "A1", "gl1")
        c.px(6, 10, "K"); c.px(9, 10, "K")
    elif style == "high_twintails":
        c.ellipse(8.0, 5.2, 4.8, 2.2, "H2"); c.hline(5, 10, 4, "H1")
        c.px(3, 5, "A1"); c.px(12, 5, "A1")
        c.rect(1, 5, 2, 8, "H2"); c.px(1, 12, "H3")
        c.rect(13, 5, 2, 8, "H2"); c.px(14, 12, "H3")
    elif style == "wavy_scarf":
        c.ellipse(8.0, 5.0, 5.2, 2.4, "H2"); c.rect(2, 6, 2, 6, "H2"); c.rect(12, 6, 2, 6, "H2")
        c.hline(5, 10, 4, "H1")
        c.rect(4, 13, 8, 3, "A2"); c.hline(5, 10, 13, "A1"); c.rect(10, 14, 2, 2, "A3")
    elif style == "cap_backward":
        c.rect(4, 6, 8, 2, "H2"); c.px(5, 7, "H3"); c.px(9, 7, "H3")
        c.ellipse(8.2, 4.4, 4.8, 2.4, "A2"); c.hline(6, 10, 3, "A1")
        c.hline(1, 5, 5, "A3"); c.hline(1, 4, 6, "A4")
    elif style == "curly_mustache":
        c.ellipse(8.0, 4.6, 5.2, 2.4, "H2"); c.px(5, 2, "H1"); c.px(10, 2, "H1")
        c.rect(3, 5, 2, 4, "H3"); c.rect(11, 5, 2, 4, "H3")
        c.hline(5, 10, 11, "H2"); c.px(4, 12, "H3"); c.px(11, 12, "H3")
        c.box(4, 8, 4, 3, "K", "gl1"); c.box(8, 8, 4, 3, "K", "gl1")
        c.px(6, 9, "K"); c.px(9, 9, "K")
    elif style == "braid_halo":
        c.ellipse(8.0, 5.2, 5.2, 2.6, "H2"); c.hline(4, 11, 3, "H1"); c.px(6, 3, "H3"); c.px(9, 3, "H3")
        c.rect(2, 6, 2, 7, "H2"); c.rect(12, 6, 2, 7, "H2")
        c.rect(10, 4, 3, 3, "A2"); c.px(11, 5, "gold1")


# ===========================================================================
# 2. PORTRAIT VIEW (32x32, y_off=1; also reused on seated-front 32x40 at y+2!)
# ===========================================================================

def _p_glasses(c: PixelCanvas, y: int, frame: str = "K", round_style: bool = False) -> None:
    if round_style:
        c.rounded_rect(9, 13 + y, 6, 5, "gl1", frame)
        c.rounded_rect(17, 13 + y, 6, 5, "gl1", frame)
    else:
        c.box(9, 13 + y, 6, 5, frame, "gl1")
        c.box(17, 13 + y, 6, 5, frame, "gl1")
    c.hline(15, 16, 14 + y, frame); c.px(8, 14 + y, frame); c.px(23, 14 + y, frame)
    c.rect(12, 15 + y, 2, 2, "K"); c.px(11, 14 + y, "w")
    c.rect(19, 15 + y, 2, 2, "K"); c.px(18, 14 + y, "w")
    c.hline(10, 13, 16 + y, "gl2"); c.hline(18, 21, 16 + y, "gl2")


def paint_portrait_hair(style: str, c: PixelCanvas, y: int = 1) -> None:
    if style == "spiky_glasses":
        c.ellipse(16.0, 8.2 + y, 8.4, 4.0, "H2")
        c.ellipse(11.0, 7.0 + y, 3.6, 2.5, "H2"); c.ellipse(21.0, 7.2 + y, 3.6, 2.5, "H2")
        c.rect(9, 3 + y, 3, 3, "H2"); c.rect(14, 2 + y, 4, 3, "H1"); c.rect(19, 3 + y, 4, 3, "H2")
        c.px(12, 2 + y, "H2"); c.px(22, 3 + y, "H3")
        c.rect(6, 8 + y, 3, 6, "H3"); c.rect(23, 8 + y, 3, 6, "H3")
        c.px(5, 10 + y, "H3"); c.px(26, 10 + y, "H3")
        c.rect(9, 9 + y, 4, 3, "H3"); c.rect(13, 9 + y, 4, 2, "H2"); c.px(15, 11 + y, "H3")
        c.rect(18, 9 + y, 5, 3, "H3")
        c.rect(11, 5 + y, 5, 2, "H1"); c.rect(17, 5 + y, 4, 2, "H1")
        c.hline(9, 13, 7 + y, "H1"); c.hline(10, 21, 9 + y, "H3")
        _p_glasses(c, y, "K", False)
    elif style == "wavy_headphones":
        c.ellipse(16.0, 8.4 + y, 8.0, 3.8, "H2")
        c.ellipse(8.0, 15.5 + y, 2.8, 6.2, "H3"); c.ellipse(24.0, 15.5 + y, 2.8, 6.2, "H3")
        c.ellipse(7.2, 18.0 + y, 2.4, 3.6, "H2"); c.ellipse(24.8, 18.0 + y, 2.4, 3.6, "H2")
        c.rect(8, 20 + y, 3, 4, "H4"); c.rect(21, 20 + y, 3, 4, "H4")
        c.rect(9, 9 + y, 4, 4, "H2"); c.rect(19, 9 + y, 4, 4, "H2")
        c.rect(12, 9 + y, 3, 3, "H3"); c.rect(17, 9 + y, 3, 3, "H3"); c.px(15, 10 + y, "H2")
        c.ellipse(13.5, 6.6 + y, 3.5, 1.3, "H1"); c.ellipse(19.5, 7.0 + y, 2.5, 1.1, "H1")
        c.vline(7, 14 + y, 19 + y, "H1"); c.vline(24, 14 + y, 19 + y, "H1")
        c.hline(12, 19, 3 + y, "A1"); c.hline(10, 21, 4 + y, "A1"); c.hline(9, 22, 5 + y, "A2")
        c.rect(7, 6 + y, 2, 4, "A1"); c.rect(23, 6 + y, 2, 4, "A1")
        c.vline(6, 9 + y, 12 + y, "A2"); c.vline(25, 9 + y, 12 + y, "A2")
        c.rounded_rect(4, 11 + y, 5, 8, "A1", "A4"); c.vline(6, 13 + y, 16 + y, "A2"); c.px(5, 17 + y, "A3")
        c.rounded_rect(23, 11 + y, 5, 8, "A1", "A4"); c.vline(25, 13 + y, 16 + y, "A2"); c.px(26, 17 + y, "A3")
    elif style == "fluffy_short":
        c.ellipse(16.0, 7.6 + y, 8.2, 4.2, "H2")
        c.ellipse(11.5, 5.2 + y, 3.6, 2.4, "H2"); c.ellipse(16.5, 4.4 + y, 3.8, 2.4, "H1")
        c.ellipse(21.0, 5.8 + y, 3.5, 2.5, "H2")
        c.px(8, 5 + y, "H2"); c.px(24, 6 + y, "H3")
        c.rect(7, 8 + y, 3, 7, "H3"); c.rect(22, 8 + y, 3, 7, "H3")
        c.rect(9, 9 + y, 4, 3, "H2"); c.rect(13, 9 + y, 3, 4, "H3"); c.rect(17, 9 + y, 5, 3, "H2")
        c.px(19, 12 + y, "H3"); c.hline(10, 14, 5 + y, "H1"); c.hline(16, 20, 5 + y, "H1")
        c.hline(9, 12, 7 + y, "H1"); c.hline(10, 21, 9 + y, "H3")
    elif style == "high_bun":
        c.ellipse(16.0, 5.4 + y, 4.9, 3.0, "H2"); c.ellipse(14.8, 4.5 + y, 2.8, 1.6, "H1")
        c.hline(12, 20, 7 + y, "H3"); c.rect(11, 7 + y, 10, 2, "A1"); c.hline(12, 19, 8 + y, "A2")
        c.ellipse(16.0, 10.4 + y, 7.8, 3.0, "H2")
        c.rect(7, 10 + y, 3, 9, "H3"); c.rect(22, 10 + y, 3, 9, "H3")
        c.rect(9, 10 + y, 5, 3, "H2"); c.rect(18, 10 + y, 5, 3, "H2")
        c.px(11, 13 + y, "H3"); c.px(20, 13 + y, "H3")
        c.hline(10, 15, 9 + y, "H1"); c.hline(17, 20, 9 + y, "H1")
        c.vline(8, 17 + y, 20 + y, "H3"); c.vline(23, 17 + y, 20 + y, "H3")
    elif style == "cap_forward":
        c.rect(7, 11 + y, 3, 7, "H2"); c.rect(22, 11 + y, 3, 7, "H2")
        c.vline(7, 13 + y, 17 + y, "H3"); c.vline(24, 13 + y, 17 + y, "H3")
        c.rect(9, 11 + y, 14, 2, "H3")
        c.ellipse(15.6, 8.2 + y, 8.0, 4.4, "A2"); c.ellipse(13.8, 6.6 + y, 4.3, 1.9, "A1")
        c.rect(15, 3 + y, 2, 1, "A3"); c.vline(16, 4 + y, 9 + y, "A3")
        c.rect(8, 10 + y, 17, 2, "A2"); c.rect(10, 11 + y, 16, 2, "A3")
        c.hline(15, 24, 10 + y, "A1"); c.hline(9, 23, 12 + y, "A4")
    elif style == "pompadour_round":
        c.ellipse(17.2, 6.2 + y, 8.4, 3.8, "H2"); c.ellipse(19.5, 4.6 + y, 5.2, 2.3, "H1")
        c.rect(22, 4 + y, 4, 3, "H2"); c.rect(7, 8 + y, 3, 7, "H3"); c.rect(22, 8 + y, 3, 7, "H3")
        c.hline(10, 22, 9 + y, "H3"); c.hline(12, 20, 5 + y, "H1")
        _p_glasses(c, y, "A2", True)
    elif style == "long_headband":
        c.ellipse(16.0, 8.2 + y, 8.4, 4.0, "H2"); c.hline(11, 20, 5 + y, "H1")
        c.rect(5, 11 + y, 5, 18, "H2"); c.rect(22, 11 + y, 5, 18, "H2")
        c.vline(5, 13 + y, 28 + y, "H3"); c.vline(26, 13 + y, 28 + y, "H3")
        c.vline(7, 13 + y, 24 + y, "H1"); c.vline(24, 13 + y, 24 + y, "H1")
        c.rect(10, 9 + y, 4, 3, "H2"); c.rect(18, 9 + y, 4, 3, "H2")
        # Graceful curved headband hugging crown with dark hair visible above it!
        c.hline(11, 20, 6 + y, "A1"); c.hline(9, 22, 7 + y, "A1"); c.hline(8, 23, 8 + y, "A2")
        c.px(9, 8 + y, "A3"); c.px(22, 8 + y, "A3")
    elif style == "twin_odango":
        c.ellipse(7.5, 6.2 + y, 3.8, 3.4, "H2"); c.ellipse(6.5, 5.2 + y, 1.8, 1.5, "H1")
        c.ellipse(24.5, 6.2 + y, 3.8, 3.4, "H2"); c.ellipse(23.5, 5.2 + y, 1.8, 1.5, "H1")
        c.rect(9, 7 + y, 2, 3, "A1"); c.rect(21, 7 + y, 2, 3, "A1")
        c.ellipse(16.0, 9.6 + y, 7.6, 3.0, "H2"); c.hline(11, 20, 8 + y, "H1")
        c.rect(7, 10 + y, 3, 7, "H3"); c.rect(22, 10 + y, 3, 7, "H3")
        c.rect(10, 10 + y, 4, 3, "H2"); c.rect(18, 10 + y, 4, 3, "H2")
    elif style == "asym_bob_clip":
        c.ellipse(16.0, 8.2 + y, 8.2, 3.8, "H2"); c.ellipse(14.0, 6.6 + y, 4.2, 1.6, "H1")
        c.rect(6, 9 + y, 4, 14, "H2"); c.ellipse(7.8, 22.0 + y, 2.6, 2.2, "H3")
        c.rect(22, 9 + y, 3, 8, "H3"); c.rect(9, 9 + y, 7, 4, "H2"); c.px(15, 12 + y, "H3")
        c.rect(18, 9 + y, 4, 2, "H2")
        c.rect(20, 10 + y, 4, 2, "A1"); c.hline(20, 23, 11 + y, "A2")
    elif style == "sidepart_beard":
        c.ellipse(16.0, 7.8 + y, 7.8, 3.4, "H2"); c.hline(10, 17, 6 + y, "H1")
        c.rect(19, 8 + y, 2, 3, "S1")  # crisp side part notch
        c.rect(7, 8 + y, 3, 8, "H3"); c.rect(22, 8 + y, 3, 8, "H3")
        c.rect(9, 9 + y, 9, 2, "H2")
        # Cozy full chin beard + mustache
        c.ellipse(16.0, 20.6 + y, 6.2, 3.4, "H3")
        c.rect(10, 18 + y, 12, 4, "H2"); c.hline(11, 20, 22 + y, "H4")
        c.hline(12, 19, 18 + y, "H3"); c.hline(14, 17, 19 + y, "o")
    elif style == "knit_beanie":
        c.ellipse(16.0, 3.6 + y, 2.6, 2.0, "A1"); c.px(15, 3 + y, "w")
        c.ellipse(16.0, 8.0 + y, 8.2, 4.2, "A2"); c.ellipse(14.0, 6.6 + y, 4.2, 1.6, "A1")
        c.rect(7, 9 + y, 18, 3, "A3"); c.hline(8, 23, 10 + y, "A2")
        for rx in range(9, 23, 3):
            c.vline(rx, 9 + y, 11 + y, "A4")
        c.rect(7, 12 + y, 3, 6, "H2"); c.rect(22, 12 + y, 3, 6, "H2")
    elif style == "round_afro":
        c.ellipse(16.0, 10.6 + y, 11.4, 8.4, "H2")
        c.ellipse(13.2, 6.4 + y, 5.2, 2.8, "H1"); c.ellipse(20.5, 7.5 + y, 3.5, 2.2, "H1")
        c.ellipse(16.0, 15.8 + y, 6.4, 5.8, ".")
    elif style == "long_ponytail":
        c.ellipse(16.0, 8.6 + y, 7.6, 3.4, "H2"); c.hline(11, 19, 7 + y, "H1")
        c.rect(7, 9 + y, 3, 7, "H3"); c.rect(22, 9 + y, 3, 7, "H3")
        c.rect(10, 9 + y, 4, 3, "H2"); c.rect(18, 9 + y, 4, 3, "H2")
        # High side-flowing ponytail trailing behind right shoulder!
        c.rect(22, 5 + y, 3, 3, "A1")
        c.ellipse(25.4, 9.0 + y, 2.8, 4.0, "H2"); c.rect(24, 11 + y, 4, 13, "H2")
        c.vline(27, 9 + y, 23 + y, "H3"); c.vline(25, 9 + y, 19 + y, "H1")
    elif style == "sun_visor":
        c.ellipse(16.0, 6.4 + y, 6.4, 3.4, "H2"); c.rect(11, 3 + y, 3, 3, "H1"); c.rect(16, 2 + y, 4, 3, "H2")
        c.rect(7, 11 + y, 3, 6, "H3"); c.rect(22, 11 + y, 3, 6, "H3")
        c.rect(7, 9 + y, 18, 2, "A2"); c.rect(8, 10 + y, 18, 2, "A1"); c.hline(9, 25, 12 + y, "A3")
    elif style == "twin_braids_low":
        c.ellipse(16.0, 8.6 + y, 8.0, 3.4, "H2"); c.hline(11, 20, 7 + y, "H1")
        c.rect(10, 9 + y, 4, 3, "H2"); c.rect(18, 9 + y, 4, 3, "H2")
        # Distinct knotted braids hanging down past shoulders
        for bx in (6, 23):
            c.rect(bx, 10 + y, 3, 17, "H2")
            for by in (13, 17, 21):
                c.hline(bx, bx + 2, by + y, "H3")
                c.px(bx + 1, by - 1 + y, "H1")
            c.rect(bx, 24 + y, 3, 2, "A1")
            c.rect(bx, 26 + y, 3, 3, "H3")
    elif style == "wolf_mullet":
        c.ellipse(16.0, 7.6 + y, 8.4, 4.0, "H2")
        c.rect(10, 3 + y, 4, 3, "H1"); c.rect(18, 3 + y, 4, 3, "H2")
        c.rect(6, 8 + y, 4, 10, "H3"); c.rect(22, 8 + y, 4, 10, "H3")
        c.rect(4, 17 + y, 5, 5, "H2"); c.rect(23, 17 + y, 5, 5, "H2")  # flaring wolf-cut wings!
        c.px(3, 20 + y, "H3"); c.px(28, 20 + y, "H3")
        c.rect(9, 9 + y, 4, 3, "H2"); c.rect(14, 9 + y, 4, 4, "H3"); c.rect(19, 9 + y, 4, 3, "H2")
    elif style == "french_beret":
        c.rect(7, 11 + y, 3, 8, "H2"); c.rect(22, 11 + y, 3, 8, "H2")
        c.ellipse(13.8, 7.4 + y, 9.6, 3.8, "A2"); c.ellipse(11.4, 6.0 + y, 4.8, 1.6, "A1")
        c.rect(14, 2 + y, 2, 2, "A3"); c.hline(7, 23, 10 + y, "A3"); c.hline(8, 22, 11 + y, "A4")
    elif style == "pixie_cateye":
        c.ellipse(16.0, 8.6 + y, 7.6, 3.0, "H2"); c.hline(11, 18, 7 + y, "H1")
        c.rect(21, 5 + y, 4, 2, "H1"); c.rect(7, 9 + y, 3, 5, "H3"); c.rect(22, 9 + y, 3, 5, "H3")
        c.rect(10, 9 + y, 5, 2, "H2")
        # Sharp cat-eye glasses with upturned outer corners
        _p_glasses(c, y, "K", False)
        c.px(8, 12 + y, "K"); c.px(7, 12 + y, "A1"); c.px(23, 12 + y, "K"); c.px(24, 12 + y, "A1")
    elif style == "buzz_sunglasses":
        c.ellipse(16.0, 9.0 + y, 7.2, 2.8, "H2"); c.hline(11, 18, 7 + y, "H1")
        c.rect(8, 9 + y, 2, 5, "H3"); c.rect(22, 9 + y, 2, 5, "H3")
        c.rect(9, 13 + y, 6, 4, "sg2"); c.rect(17, 13 + y, 6, 4, "sg2")
        c.hline(8, 23, 13 + y, "K"); c.hline(15, 16, 14 + y, "K")
        c.hline(10, 12, 14 + y, "sg1"); c.hline(18, 20, 14 + y, "sg1")
        c.px(10, 15 + y, "w"); c.px(18, 15 + y, "w")
    elif style == "curtain_headset":
        c.ellipse(16.0, 8.2 + y, 8.0, 3.6, "H2")
        c.rect(7, 9 + y, 3, 9, "H2"); c.rect(22, 9 + y, 3, 9, "H2")
        c.rect(9, 9 + y, 5, 4, "H2"); c.rect(18, 9 + y, 5, 4, "H2")
        c.hline(10, 14, 7 + y, "H1"); c.hline(17, 21, 7 + y, "H1")
        # Slim left-side comms headset + boom mic curving to chin
        c.hline(10, 21, 4 + y, "A2"); c.vline(6, 6 + y, 14 + y, "A2")
        c.rounded_rect(4, 13 + y, 4, 6, "A1", "A4")
        c.line(6, 18 + y, 12, 20 + y, "A4"); c.rect(12, 19 + y, 3, 2, "A1")
    elif style == "bucket_hat":
        c.rect(7, 12 + y, 3, 9, "H2"); c.rect(22, 12 + y, 3, 9, "H2")
        c.ellipse(7.5, 20.0 + y, 2.2, 2.2, "H3"); c.ellipse(24.5, 20.0 + y, 2.2, 2.2, "H3")
        c.rect(9, 4 + y, 14, 6, "A2"); c.hline(10, 21, 4 + y, "A1")
        c.hline(9, 22, 9 + y, "A3")
        c.rect(5, 10 + y, 22, 2, "A2"); c.rect(4, 11 + y, 24, 2, "A3"); c.hline(6, 25, 10 + y, "A1")
    elif style == "pineapple_puff":
        c.ellipse(16.0, 5.4 + y, 7.0, 3.6, "H2"); c.ellipse(13.5, 4.0 + y, 3.4, 1.8, "H1")
        c.ellipse(19.0, 4.4 + y, 2.8, 1.6, "H1")
        c.rect(10, 8 + y, 12, 2, "A1"); c.hline(11, 20, 9 + y, "A2")
        c.rect(7, 10 + y, 3, 6, "H3"); c.rect(22, 10 + y, 3, 6, "H3")
        _p_glasses(c, y, "K", True)
    elif style == "swept_locs":
        c.ellipse(16.0, 8.0 + y, 8.2, 3.8, "H2"); c.hline(10, 20, 6 + y, "H1")
        c.rect(5, 9 + y, 5, 16, "H2"); c.vline(6, 10 + y, 24 + y, "H3"); c.vline(8, 11 + y, 25 + y, "H3")
        c.rect(4, 13 + y, 2, 11, "H3"); c.rect(22, 9 + y, 4, 11, "H2"); c.vline(24, 10 + y, 19 + y, "H3")
        c.rect(9, 9 + y, 6, 3, "H2")
    elif style == "hightop_band":
        c.rect(8, 3 + y, 16, 6, "H2"); c.hline(8, 23, 3 + y, "H1"); c.rect(9, 4 + y, 12, 2, "H1")
        c.vline(23, 4 + y, 8 + y, "H3")
        c.rect(8, 9 + y, 16, 3, "A2"); c.hline(8, 23, 10 + y, "A1"); c.hline(8, 23, 11 + y, "A3")
        c.rect(7, 11 + y, 2, 4, "H3"); c.rect(23, 11 + y, 2, 4, "H3")
    elif style == "ribbon_bow":
        c.ellipse(16.0, 9.2 + y, 8.0, 3.2, "H2")
        c.rect(6, 10 + y, 4, 14, "H2"); c.rect(22, 10 + y, 4, 14, "H2")
        c.rect(10, 10 + y, 4, 3, "H2"); c.rect(18, 10 + y, 4, 3, "H2")
        # Big charming ribbon bow on top!
        c.ellipse(10.2, 5.6 + y, 4.4, 2.8, "A2"); c.ellipse(21.8, 5.6 + y, 4.4, 2.8, "A2")
        c.ellipse(9.5, 4.8 + y, 2.2, 1.2, "A1"); c.ellipse(21.2, 4.8 + y, 2.2, 1.2, "A1")
        c.rect(14, 4 + y, 4, 4, "A1"); c.hline(14, 17, 7 + y, "A3")
    elif style == "emo_fringe":
        c.ellipse(16.0, 8.0 + y, 8.4, 3.8, "H2"); c.hline(10, 19, 6 + y, "H1")
        c.rect(6, 9 + y, 4, 11, "H3"); c.rect(22, 9 + y, 4, 11, "H3")
        # Dramatic sweeping fringe diagonally across right eye
        for i in range(9):
            c.hline(14 + i // 2, 23, 9 + y + i, "H2")
        c.hline(16, 22, 11 + y, "H1"); c.vline(22, 11 + y, 17 + y, "H3")
    elif style == "low_chignon":
        c.ellipse(16.0, 8.6 + y, 7.8, 3.2, "H2"); c.hline(11, 20, 7 + y, "H1")
        c.rect(7, 9 + y, 3, 9, "H3"); c.rect(22, 9 + y, 3, 9, "H3")
        c.ellipse(25.4, 19.6 + y, 3.2, 3.2, "H2"); c.ellipse(24.8, 18.6 + y, 1.4, 1.4, "H1")
        c.vline(23, 17 + y, 21 + y, "A1")
        _p_glasses(c, y, "A2", True)
    elif style == "high_twintails":
        c.ellipse(16.0, 8.6 + y, 7.8, 3.4, "H2"); c.hline(11, 20, 7 + y, "H1")
        c.rect(10, 9 + y, 4, 3, "H2"); c.rect(18, 9 + y, 4, 3, "H2")
        c.rect(7, 7 + y, 2, 3, "A1"); c.rect(23, 7 + y, 2, 3, "A1")
        # Wide flaring twin tails!
        c.ellipse(5.5, 14.5 + y, 2.2, 6.8, "H2"); c.vline(4, 11 + y, 20 + y, "H3")
        c.ellipse(26.5, 14.5 + y, 2.2, 6.8, "H2"); c.vline(27, 11 + y, 20 + y, "H3")
        c.vline(6, 11 + y, 17 + y, "H1"); c.vline(25, 11 + y, 17 + y, "H1")
    elif style == "wavy_scarf":
        c.ellipse(16.0, 8.2 + y, 7.6, 3.2, "H2"); c.hline(11, 20, 7 + y, "H1")
        c.ellipse(7.2, 14.5 + y, 2.2, 4.5, "H2"); c.ellipse(24.8, 14.5 + y, 2.2, 4.5, "H2")
        c.rect(9, 9 + y, 4, 3, "H2"); c.rect(19, 9 + y, 4, 3, "H2")
        # Cozy chunky crimson knit scarf billowing wide around neck + trailing end!
        c.rect(7, 20 + y, 18, 5, "A2"); c.hline(8, 23, 20 + y, "A1"); c.hline(8, 23, 24 + y, "A3")
        c.rect(18, 24 + y, 5, 6, "A2"); c.vline(22, 24 + y, 29 + y, "A3"); c.hline(18, 22, 29 + y, "A1")
    elif style == "cap_backward":
        c.rect(9, 10 + y, 14, 3, "H2"); c.px(11, 13 + y, "H3"); c.px(16, 13 + y, "H3"); c.px(20, 12 + y, "H3")
        c.rect(7, 11 + y, 3, 6, "H3"); c.rect(22, 11 + y, 3, 6, "H3")
        c.ellipse(16.6, 7.6 + y, 7.6, 4.0, "A2"); c.ellipse(18.0, 6.2 + y, 3.8, 1.6, "A1")
        # Backward visor sticking out to the LEFT!
        c.rect(3, 8 + y, 7, 2, "A3"); c.rect(4, 10 + y, 6, 2, "A4"); c.hline(4, 9, 8 + y, "A2")
    elif style == "curly_mustache":
        c.ellipse(16.0, 7.8 + y, 8.2, 3.8, "H2")
        c.ellipse(11.5, 5.4 + y, 3.2, 2.0, "H1"); c.ellipse(20.5, 5.6 + y, 3.2, 2.0, "H2")
        c.rect(7, 8 + y, 3, 8, "H3"); c.rect(22, 8 + y, 3, 8, "H3")
        _p_glasses(c, y, "K", True)
        # Classic cozy handlebar mustache!
        c.rect(11, 18 + y, 10, 2, "H2"); c.hline(12, 19, 18 + y, "H1")
        c.rect(9, 19 + y, 3, 2, "H3"); c.rect(20, 19 + y, 3, 2, "H3")
    elif style == "braid_halo":
        c.ellipse(16.0, 8.0 + y, 8.4, 4.0, "H2")
        for bx in range(9, 23, 3):
            c.rect(bx, 5 + y, 2, 3, "H1"); c.px(bx + 2, 6 + y, "H3")
        c.rect(6, 9 + y, 4, 13, "H2"); c.rect(22, 9 + y, 4, 13, "H2")
        c.rect(10, 10 + y, 4, 2, "H2"); c.rect(18, 10 + y, 4, 2, "H2")
        # Cute pixel blossom tucked at right temple!
        c.rect(20, 7 + y, 4, 4, "A2"); c.px(21, 8 + y, "gold1"); c.px(22, 8 + y, "gold1")
        c.px(21, 7 + y, "A1"); c.px(20, 9 + y, "A1")


# ===========================================================================
# 3. BUST VIEW (48x48, y_off=2)
# ===========================================================================

def _b_glasses(c: PixelCanvas, y: int, frame: str = "K", round_style: bool = False) -> None:
    if round_style:
        c.rounded_rect(15, 17 + y, 8, 6, "gl1", frame)
        c.rounded_rect(25, 17 + y, 8, 6, "gl1", frame)
    else:
        c.box(15, 17 + y, 8, 6, frame, "gl1")
        c.box(25, 17 + y, 8, 6, frame, "gl1")
    c.hline(23, 24, 19 + y, frame); c.hline(13, 14, 19 + y, frame); c.hline(33, 34, 19 + y, frame)
    c.rect(18, 19 + y, 3, 3, "K"); c.px(17, 18 + y, "w")
    c.rect(27, 19 + y, 3, 3, "K"); c.px(26, 18 + y, "w")
    c.hline(16, 21, 21 + y, "gl2"); c.hline(26, 31, 21 + y, "gl2")


def paint_bust_hair(style: str, c: PixelCanvas, y: int = 2) -> None:
    if style == "spiky_glasses":
        c.rect(13, 8 + y, 22, 6, "H2"); c.ellipse(24.0, 10.6 + y, 11.4, 4.4, "H2")
        c.rect(13, 4 + y, 4, 5, "H2"); c.px(14, 3 + y, "H2")
        c.rect(18, 2 + y, 5, 6, "H1"); c.rect(19, 1 + y, 3, 2, "H1")
        c.rect(24, 3 + y, 5, 5, "H2"); c.px(26, 2 + y, "H1")
        c.rect(30, 4 + y, 4, 5, "H2"); c.px(32, 3 + y, "H3")
        c.rect(10, 10 + y, 4, 9, "H3"); c.rect(34, 10 + y, 4, 9, "H3")
        c.px(9, 12 + y, "H3"); c.px(38, 12 + y, "H3")
        c.rect(14, 12 + y, 5, 4, "H3"); c.rect(20, 12 + y, 6, 3, "H2"); c.px(22, 15 + y, "H3")
        c.rect(27, 12 + y, 6, 4, "H3")
        c.rect(15, 6 + y, 6, 2, "H1"); c.rect(24, 6 + y, 5, 2, "H1"); c.hline(14, 33, 11 + y, "H3")
        _b_glasses(c, y, "K", False)
    elif style == "wavy_headphones":
        c.ellipse(24.0, 11.2 + y, 11.6, 5.4, "H2")
        c.ellipse(12.5, 21.5 + y, 4.0, 9.2, "H3"); c.ellipse(35.5, 21.5 + y, 4.0, 9.2, "H3")
        c.ellipse(11.0, 24.5 + y, 3.2, 5.2, "H2"); c.ellipse(37.0, 24.5 + y, 3.2, 5.2, "H2")
        c.rect(13, 27 + y, 4, 5, "H4"); c.rect(31, 27 + y, 4, 5, "H4")
        c.rect(14, 12 + y, 5, 5, "H2"); c.rect(29, 12 + y, 5, 5, "H2")
        c.rect(18, 12 + y, 5, 4, "H3"); c.rect(25, 12 + y, 5, 4, "H3")
        c.ellipse(20.0, 8.2 + y, 5.0, 1.8, "H1"); c.ellipse(29.0, 8.6 + y, 3.5, 1.5, "H1")
        c.vline(11, 18 + y, 26 + y, "H1"); c.vline(36, 18 + y, 26 + y, "H1")
        c.hline(17, 30, 4 + y, "A1"); c.hline(14, 33, 5 + y, "A1"); c.hline(13, 34, 6 + y, "A2")
        c.rect(10, 7 + y, 3, 6, "A1"); c.rect(35, 7 + y, 3, 6, "A1")
        c.rect(9, 11 + y, 2, 6, "A2"); c.rect(37, 11 + y, 2, 6, "A2")
        c.rounded_rect(7, 15 + y, 6, 11, "A1", "A4"); c.rect(9, 17 + y, 2, 7, "A2")
        c.rounded_rect(35, 15 + y, 6, 11, "A1", "A4"); c.rect(37, 17 + y, 2, 7, "A2")
    elif style == "fluffy_short":
        c.ellipse(24.0, 10.5 + y, 12.0, 6.0, "H2")
        c.ellipse(17.0, 7.2 + y, 5.4, 3.4, "H2"); c.ellipse(24.5, 6.0 + y, 5.6, 3.4, "H1")
        c.ellipse(31.5, 8.0 + y, 5.0, 3.4, "H2")
        c.rect(10, 11 + y, 4, 10, "H3"); c.rect(34, 11 + y, 4, 10, "H3")
        c.rect(14, 12 + y, 6, 4, "H2"); c.rect(20, 12 + y, 5, 5, "H3"); c.rect(26, 12 + y, 7, 4, "H2")
        c.px(28, 16 + y, "H3"); c.ellipse(20.0, 7.0 + y, 4.5, 1.8, "H1")
        c.ellipse(28.5, 7.5 + y, 3.5, 1.6, "H1"); c.hline(14, 33, 11 + y, "H3")
    elif style == "high_bun":
        c.ellipse(24.0, 6.4 + y, 7.0, 4.2, "H2"); c.ellipse(22.2, 5.3 + y, 4.0, 2.2, "H1")
        c.hline(18, 30, 9 + y, "H3"); c.rect(17, 9 + y, 14, 2, "A1"); c.hline(18, 29, 10 + y, "A2")
        c.ellipse(24.0, 13.5 + y, 11.4, 4.5, "H2")
        c.rect(11, 13 + y, 4, 12, "H3"); c.rect(33, 13 + y, 4, 12, "H3")
        c.rect(14, 13 + y, 7, 4, "H2"); c.rect(27, 13 + y, 7, 4, "H2")
        c.px(17, 17 + y, "H3"); c.px(30, 17 + y, "H3")
        c.hline(15, 22, 12 + y, "H1"); c.hline(26, 31, 12 + y, "H1")
    elif style == "cap_forward":
        c.rect(11, 14 + y, 4, 9, "H2"); c.rect(33, 14 + y, 4, 9, "H2")
        c.vline(11, 16 + y, 22 + y, "H3"); c.vline(36, 16 + y, 22 + y, "H3")
        c.rect(14, 14 + y, 20, 2, "H3")
        c.ellipse(23.5, 10.6 + y, 11.6, 6.2, "A2"); c.ellipse(20.6, 8.2 + y, 6.0, 2.6, "A1")
        c.rect(22, 3 + y, 4, 2, "A3"); c.vline(24, 5 + y, 13 + y, "A3")
        c.rect(13, 14 + y, 24, 3, "A2"); c.rect(15, 16 + y, 23, 2, "A3")
        c.hline(22, 36, 14 + y, "A1"); c.hline(14, 35, 17 + y, "A4")
    elif style == "pompadour_round":
        c.ellipse(25.5, 8.4 + y, 12.2, 5.4, "H2"); c.ellipse(28.5, 6.0 + y, 7.6, 3.2, "H1")
        c.rect(33, 5 + y, 5, 4, "H2"); c.rect(11, 11 + y, 4, 10, "H3"); c.rect(33, 11 + y, 4, 10, "H3")
        c.hline(14, 33, 12 + y, "H3")
        _b_glasses(c, y, "A2", True)
    elif style == "long_headband":
        c.ellipse(24.0, 11.4 + y, 11.8, 5.2, "H2")
        c.rect(9, 12 + y, 6, 28, "H2"); c.rect(33, 12 + y, 6, 28, "H2")
        c.vline(9, 15 + y, 39 + y, "H3"); c.vline(38, 15 + y, 39 + y, "H3")
        c.vline(11, 16 + y, 35 + y, "H1"); c.vline(35, 16 + y, 35 + y, "H1")
        c.rect(14, 12 + y, 6, 4, "H2"); c.rect(28, 12 + y, 6, 4, "H2")
        c.rect(13, 8 + y, 22, 2, "A1"); c.hline(12, 35, 10 + y, "A2"); c.hline(13, 34, 11 + y, "A3")
    elif style == "twin_odango":
        c.ellipse(11.5, 8.2 + y, 5.4, 4.8, "H2"); c.ellipse(10.0, 6.8 + y, 2.6, 2.0, "H1")
        c.ellipse(36.5, 8.2 + y, 5.4, 4.8, "H2"); c.ellipse(35.0, 6.8 + y, 2.6, 2.0, "H1")
        c.rect(14, 9 + y, 3, 4, "A1"); c.rect(31, 9 + y, 3, 4, "A1")
        c.ellipse(24.0, 13.0 + y, 11.2, 4.2, "H2"); c.hline(16, 31, 11 + y, "H1")
        c.rect(11, 13 + y, 4, 10, "H3"); c.rect(33, 13 + y, 4, 10, "H3")
        c.rect(14, 13 + y, 6, 4, "H2"); c.rect(28, 13 + y, 6, 4, "H2")
    elif style == "asym_bob_clip":
        c.ellipse(24.0, 11.0 + y, 12.0, 5.4, "H2"); c.ellipse(21.0, 8.6 + y, 6.0, 2.2, "H1")
        c.rect(9, 12 + y, 6, 20, "H2"); c.ellipse(11.6, 31.0 + y, 3.8, 3.2, "H3")
        c.rect(33, 12 + y, 4, 11, "H3"); c.rect(14, 12 + y, 10, 5, "H2"); c.rect(27, 12 + y, 6, 3, "H2")
        c.rect(29, 13 + y, 6, 2, "A1"); c.hline(29, 34, 15 + y, "A2")
    elif style == "sidepart_beard":
        c.ellipse(24.0, 10.6 + y, 11.2, 4.8, "H2"); c.hline(15, 25, 8 + y, "H1")
        c.rect(28, 11 + y, 3, 4, "S1")
        c.rect(11, 11 + y, 4, 11, "H3"); c.rect(33, 11 + y, 4, 11, "H3")
        c.rect(14, 12 + y, 13, 3, "H2")
        c.ellipse(24.0, 27.6 + y, 8.8, 4.8, "H3")
        c.rect(16, 24 + y, 16, 5, "H2"); c.hline(17, 30, 30 + y, "H4")
        c.hline(18, 29, 24 + y, "H3"); c.hline(22, 25, 25 + y, "o")
    elif style == "knit_beanie":
        c.ellipse(24.0, 4.2 + y, 3.6, 2.8, "A1"); c.rect(22, 3 + y, 2, 2, "w")
        c.ellipse(24.0, 10.8 + y, 12.0, 6.0, "A2"); c.ellipse(21.0, 8.6 + y, 6.0, 2.2, "A1")
        c.rect(11, 12 + y, 26, 4, "A3"); c.hline(12, 35, 13 + y, "A2")
        for rx in range(13, 35, 4):
            c.vline(rx, 12 + y, 15 + y, "A4")
        c.rect(11, 16 + y, 4, 9, "H2"); c.rect(33, 16 + y, 4, 9, "H2")
    elif style == "round_afro":
        c.ellipse(24.0, 14.8 + y, 16.4, 11.8, "H2")
        c.ellipse(20.0, 8.6 + y, 7.6, 3.8, "H1"); c.ellipse(30.5, 10.2 + y, 5.2, 3.0, "H1")
        c.ellipse(24.0, 20.6 + y, 8.8, 7.8, ".")
    elif style == "long_ponytail":
        c.ellipse(24.0, 11.4 + y, 11.2, 4.8, "H2"); c.hline(16, 29, 9 + y, "H1")
        c.rect(11, 12 + y, 4, 10, "H3"); c.rect(33, 12 + y, 4, 10, "H3")
        c.rect(14, 12 + y, 6, 4, "H2"); c.rect(28, 12 + y, 6, 4, "H2")
        c.rect(33, 7 + y, 4, 4, "A1")
        c.ellipse(37.6, 12.6 + y, 4.0, 5.8, "H2"); c.rect(35, 16 + y, 6, 19, "H2")
        c.vline(40, 13 + y, 34 + y, "H3"); c.vline(37, 13 + y, 28 + y, "H1")
    elif style == "sun_visor":
        c.ellipse(24.0, 8.2 + y, 9.4, 4.8, "H2"); c.rect(17, 3 + y, 4, 4, "H1"); c.rect(24, 2 + y, 5, 4, "H2")
        c.rect(11, 15 + y, 4, 8, "H3"); c.rect(33, 15 + y, 4, 8, "H3")
        c.rect(11, 12 + y, 26, 3, "A2"); c.rect(13, 14 + y, 25, 3, "A1"); c.hline(14, 37, 17 + y, "A3")
    elif style == "twin_braids_low":
        c.ellipse(24.0, 11.4 + y, 11.6, 4.8, "H2"); c.hline(16, 30, 9 + y, "H1")
        c.rect(14, 12 + y, 6, 4, "H2"); c.rect(28, 12 + y, 6, 4, "H2")
        for bx in (9, 35):
            c.rect(bx, 13 + y, 4, 25, "H2")
            for by in (17, 22, 27, 32):
                c.hline(bx, bx + 3, by + y, "H3")
                c.px(bx + 1, by - 2 + y, "H1")
            c.rect(bx, 34 + y, 4, 3, "A1")
            c.rect(bx, 37 + y, 4, 4, "H3")
    elif style == "wolf_mullet":
        c.ellipse(24.0, 10.4 + y, 12.2, 5.6, "H2")
        c.rect(15, 4 + y, 5, 4, "H1"); c.rect(26, 4 + y, 5, 4, "H2")
        c.rect(9, 11 + y, 5, 14, "H3"); c.rect(34, 11 + y, 5, 14, "H3")
        c.rect(6, 23 + y, 7, 7, "H2"); c.rect(35, 23 + y, 7, 7, "H2")
        c.rect(5, 27 + y, 3, 3, "H3"); c.rect(40, 27 + y, 3, 3, "H3")
        c.rect(14, 12 + y, 6, 4, "H2"); c.rect(21, 12 + y, 6, 5, "H3"); c.rect(28, 12 + y, 6, 4, "H2")
    elif style == "french_beret":
        c.rect(11, 15 + y, 4, 11, "H2"); c.rect(33, 15 + y, 4, 11, "H2")
        c.ellipse(20.8, 9.8 + y, 13.8, 5.4, "A2"); c.ellipse(17.2, 7.8 + y, 6.8, 2.2, "A1")
        c.rect(21, 3 + y, 3, 2, "A3"); c.rect(11, 13 + y, 24, 2, "A3"); c.hline(12, 33, 15 + y, "A4")
    elif style == "pixie_cateye":
        c.ellipse(24.0, 11.4 + y, 11.2, 4.2, "H2"); c.hline(16, 27, 9 + y, "H1")
        c.rect(31, 7 + y, 5, 3, "H1"); c.rect(11, 12 + y, 4, 7, "H3"); c.rect(33, 12 + y, 4, 7, "H3")
        c.rect(14, 12 + y, 7, 3, "H2")
        _b_glasses(c, y, "K", False)
        c.rect(12, 16 + y, 3, 2, "K"); c.px(11, 15 + y, "A1")
        c.rect(33, 16 + y, 3, 2, "K"); c.px(36, 15 + y, "A1")
    elif style == "buzz_sunglasses":
        c.ellipse(24.0, 12.2 + y, 10.6, 3.8, "H2"); c.hline(17, 27, 10 + y, "H1")
        c.rect(12, 12 + y, 3, 7, "H3"); c.rect(33, 12 + y, 3, 7, "H3")
        c.rect(15, 17 + y, 8, 6, "sg2"); c.rect(25, 17 + y, 8, 6, "sg2")
        c.hline(13, 34, 17 + y, "K"); c.hline(23, 24, 19 + y, "K")
        c.hline(16, 20, 19 + y, "sg1"); c.hline(26, 30, 19 + y, "sg1")
        c.px(16, 20 + y, "w"); c.px(26, 20 + y, "w")
    elif style == "curtain_headset":
        c.ellipse(24.0, 11.0 + y, 11.6, 5.0, "H2")
        c.rect(11, 12 + y, 4, 12, "H2"); c.rect(33, 12 + y, 4, 12, "H2")
        c.rect(14, 12 + y, 7, 5, "H2"); c.rect(27, 12 + y, 7, 5, "H2")
        c.hline(15, 21, 9 + y, "H1"); c.hline(26, 32, 9 + y, "H1")
        c.hline(15, 32, 5 + y, "A2"); c.vline(9, 8 + y, 19 + y, "A2")
        c.rounded_rect(7, 17 + y, 6, 8, "A1", "A4")
        c.line(10, 24 + y, 18, 27 + y, "A4"); c.rect(18, 26 + y, 4, 2, "A1")
    elif style == "bucket_hat":
        c.rect(11, 16 + y, 4, 12, "H2"); c.rect(33, 16 + y, 4, 12, "H2")
        c.ellipse(11.2, 27.0 + y, 3.2, 3.0, "H3"); c.ellipse(36.8, 27.0 + y, 3.2, 3.0, "H3")
        c.rect(13, 5 + y, 22, 9, "A2"); c.hline(14, 33, 5 + y, "A1"); c.hline(13, 34, 13 + y, "A3")
        c.rect(8, 14 + y, 32, 3, "A2"); c.rect(6, 16 + y, 36, 2, "A3"); c.hline(9, 38, 14 + y, "A1")
    elif style == "pineapple_puff":
        c.ellipse(24.0, 6.8 + y, 10.2, 5.2, "H2"); c.ellipse(20.5, 4.8 + y, 5.0, 2.4, "H1")
        c.ellipse(28.5, 5.4 + y, 4.0, 2.2, "H1")
        c.rect(15, 11 + y, 18, 3, "A1"); c.hline(16, 31, 13 + y, "A2")
        c.rect(11, 13 + y, 4, 9, "H3"); c.rect(33, 13 + y, 4, 9, "H3")
        _b_glasses(c, y, "K", True)
    elif style == "swept_locs":
        c.ellipse(24.0, 10.8 + y, 12.0, 5.4, "H2"); c.hline(15, 30, 8 + y, "H1")
        c.rect(8, 12 + y, 7, 23, "H2"); c.vline(9, 13 + y, 34 + y, "H3"); c.vline(12, 14 + y, 35 + y, "H3")
        c.rect(6, 18 + y, 3, 16, "H3"); c.rect(33, 12 + y, 6, 16, "H2"); c.vline(36, 13 + y, 27 + y, "H3")
        c.rect(14, 12 + y, 8, 4, "H2")
    elif style == "hightop_band":
        c.rect(12, 4 + y, 24, 9, "H2"); c.hline(12, 35, 4 + y, "H1"); c.rect(14, 5 + y, 18, 3, "H1")
        c.vline(35, 5 + y, 12 + y, "H3")
        c.rect(12, 13 + y, 24, 4, "A2"); c.hline(12, 35, 14 + y, "A1"); c.hline(12, 35, 16 + y, "A3")
        c.rect(11, 15 + y, 3, 6, "H3"); c.rect(34, 15 + y, 3, 6, "H3")
    elif style == "ribbon_bow":
        c.ellipse(24.0, 12.4 + y, 11.6, 4.6, "H2")
        c.rect(9, 13 + y, 6, 20, "H2"); c.rect(33, 13 + y, 6, 20, "H2")
        c.rect(14, 13 + y, 6, 4, "H2"); c.rect(28, 13 + y, 6, 4, "H2")
        c.ellipse(15.2, 7.2 + y, 6.4, 4.0, "A2"); c.ellipse(32.8, 7.2 + y, 6.4, 4.0, "A2")
        c.ellipse(14.0, 6.0 + y, 3.2, 1.8, "A1"); c.ellipse(31.8, 6.0 + y, 3.2, 1.8, "A1")
        c.rect(21, 5 + y, 6, 5, "A1"); c.hline(21, 26, 9 + y, "A3")
    elif style == "emo_fringe":
        c.ellipse(24.0, 10.8 + y, 12.0, 5.4, "H2"); c.hline(15, 29, 8 + y, "H1")
        c.rect(9, 12 + y, 6, 15, "H3"); c.rect(33, 12 + y, 6, 15, "H3")
        for i in range(13):
            c.hline(21 + i // 2, 34, 12 + y + i, "H2")
        c.hline(23, 33, 15 + y, "H1"); c.vline(33, 14 + y, 24 + y, "H3")
    elif style == "low_chignon":
        c.ellipse(24.0, 11.4 + y, 11.4, 4.6, "H2"); c.hline(16, 30, 9 + y, "H1")
        c.rect(11, 12 + y, 4, 12, "H3"); c.rect(33, 12 + y, 4, 12, "H3")
        c.ellipse(37.8, 27.0 + y, 4.6, 4.6, "H2"); c.ellipse(36.8, 25.6 + y, 2.0, 2.0, "H1")
        c.rect(34, 24 + y, 2, 6, "A1")
        _b_glasses(c, y, "A2", True)
    elif style == "high_twintails":
        c.ellipse(24.0, 11.4 + y, 11.4, 4.8, "H2"); c.hline(16, 30, 9 + y, "H1")
        c.rect(14, 12 + y, 6, 4, "H2"); c.rect(28, 12 + y, 6, 4, "H2")
        c.rect(10, 9 + y, 3, 4, "A1"); c.rect(35, 9 + y, 3, 4, "A1")
        c.ellipse(7.0, 20.5 + y, 3.4, 10.2, "H2"); c.vline(5, 15 + y, 29 + y, "H3")
        c.ellipse(41.0, 20.5 + y, 3.4, 10.2, "H2"); c.vline(42, 15 + y, 29 + y, "H3")
        c.vline(7, 15 + y, 25 + y, "H1"); c.vline(40, 15 + y, 25 + y, "H1")
    elif style == "wavy_scarf":
        c.ellipse(24.0, 11.2 + y, 11.8, 5.2, "H2"); c.hline(16, 30, 9 + y, "H1")
        c.rect(9, 12 + y, 6, 17, "H2"); c.rect(33, 12 + y, 6, 17, "H2")
        c.rect(14, 12 + y, 6, 4, "H2"); c.rect(28, 12 + y, 6, 4, "H2")
        c.rect(13, 29 + y, 22, 6, "A2"); c.hline(14, 33, 29 + y, "A1"); c.hline(14, 33, 34 + y, "A3")
        c.rect(27, 34 + y, 6, 9, "A2"); c.vline(32, 34 + y, 42 + y, "A3"); c.hline(27, 32, 42 + y, "A1")
    elif style == "cap_backward":
        c.rect(14, 13 + y, 20, 4, "H2"); c.rect(17, 17 + y, 3, 2, "H3"); c.rect(25, 17 + y, 3, 2, "H3")
        c.rect(11, 14 + y, 4, 9, "H3"); c.rect(33, 14 + y, 4, 9, "H3")
        c.ellipse(24.8, 10.0 + y, 11.2, 5.8, "A2"); c.ellipse(27.0, 8.0 + y, 5.4, 2.4, "A1")
        c.rect(5, 11 + y, 10, 3, "A3"); c.rect(6, 14 + y, 9, 2, "A4"); c.hline(6, 14, 11 + y, "A2")
    elif style == "curly_mustache":
        c.ellipse(24.0, 10.4 + y, 12.0, 5.4, "H2")
        c.ellipse(17.0, 7.0 + y, 4.6, 2.8, "H1"); c.ellipse(31.0, 7.4 + y, 4.6, 2.8, "H2")
        c.rect(11, 11 + y, 4, 11, "H3"); c.rect(33, 11 + y, 4, 11, "H3")
        _b_glasses(c, y, "K", True)
        c.rect(16, 24 + y, 16, 3, "H2"); c.hline(18, 29, 24 + y, "H1")
        c.rect(13, 25 + y, 4, 3, "H3"); c.rect(31, 25 + y, 4, 3, "H3")
    elif style == "braid_halo":
        c.ellipse(24.0, 10.8 + y, 12.2, 5.6, "H2")
        for bx in range(13, 34, 4):
            c.rect(bx, 6 + y, 3, 4, "H1"); c.px(bx + 3, 8 + y, "H3")
        c.rect(9, 12 + y, 6, 18, "H2"); c.rect(33, 12 + y, 6, 18, "H2")
        c.rect(14, 13 + y, 6, 3, "H2"); c.rect(28, 13 + y, 6, 3, "H2")
        c.rect(29, 9 + y, 6, 6, "A2"); c.rect(31, 11 + y, 2, 2, "gold1")
        c.hline(30, 33, 9 + y, "A1")


# ===========================================================================
# 4. SEATED SIDE VIEW (28x40, facing RIGHT; x<=21 to keep raise-hand air gap!)
# ===========================================================================

def _s_glasses(c: PixelCanvas, frame: str = "K") -> None:
    c.box(15, 11, 5, 4, frame, "gl1")
    c.hline(11, 15, 12, frame)
    c.rect(17, 12, 2, 2, "K"); c.px(16, 12, "w")


def paint_seated_side_hair(style: str, c: PixelCanvas) -> None:
    if style == "spiky_glasses":
        c.ellipse(12.2, 6.8, 7.6, 3.8, "H2")
        c.px(7, 2, "H2"); c.px(11, 1, "H1"); c.px(15, 2, "H2")
        c.ellipse(7.0, 11.5, 3.2, 4.8, "H3"); c.rect(6, 13, 3, 4, "H4")
        c.rect(15, 8, 5, 3, "H2"); c.px(19, 10, "H3"); c.ellipse(11.0, 5.2, 3.4, 1.4, "H1")
        _s_glasses(c, "K")
    elif style == "wavy_headphones":
        c.ellipse(11.8, 7.5, 7.4, 3.6, "H2")
        c.ellipse(6.4, 13.5, 3.6, 6.2, "H3"); c.ellipse(5.5, 17.5, 2.8, 3.2, "H2")
        c.rect(15, 9, 5, 3, "H2"); c.px(18, 11, "H3")
        c.ellipse(10.5, 6.0, 3.2, 1.4, "H1"); c.vline(5, 12, 16, "H1")
        c.rect(9, 3, 5, 2, "A1"); c.vline(10, 5, 11, "A1"); c.vline(11, 5, 11, "A2")
        c.rounded_rect(8, 11, 5, 6, "A1", "A4"); c.rect(10, 12, 2, 4, "A2")
    elif style == "fluffy_short":
        c.ellipse(12.2, 6.8, 7.4, 3.8, "H2")
        c.ellipse(8.2, 4.6, 3.2, 2.2, "H2"); c.ellipse(13.2, 4.0, 3.5, 2.2, "H1")
        c.ellipse(6.8, 11.2, 3.4, 4.6, "H3"); c.px(3, 11, "H3")
        c.rect(15, 8, 6, 3, "H2"); c.px(20, 10, "H3"); c.hline(9, 14, 5, "H1")
        c.rect(11, 13, 2, 3, "S3")
    elif style == "high_bun":
        c.ellipse(6.5, 4.8, 4.4, 3.8, "H2"); c.ellipse(5.6, 3.8, 2.3, 1.8, "H1")
        c.rect(9, 6, 2, 4, "A1"); c.px(10, 9, "A2")
        c.ellipse(12.8, 8.2, 6.8, 3.2, "H2"); c.ellipse(7.8, 12.2, 3.0, 4.2, "H3")
        c.rect(15, 8, 5, 3, "H2"); c.px(19, 10, "H3"); c.hline(10, 16, 7, "H1")
        c.rect(11, 13, 2, 3, "S3")
    elif style == "cap_forward":
        c.ellipse(7.8, 12.8, 3.2, 3.6, "H2"); c.rect(11, 13, 2, 3, "S3")
        c.ellipse(12.2, 7.6, 6.8, 3.8, "A2"); c.ellipse(10.8, 6.0, 3.5, 1.7, "A1")
        c.px(12, 3, "A3"); c.rect(12, 9, 9, 2, "A2")
        c.hline(13, 21, 10, "A3"); c.hline(16, 20, 9, "A1"); c.hline(7, 20, 11, "A4")
    elif style == "pompadour_round":
        c.ellipse(13.8, 5.6, 7.2, 3.4, "H2"); c.ellipse(16.2, 4.2, 4.4, 2.0, "H1")
        c.ellipse(7.2, 11.4, 3.0, 4.4, "H3"); c.rect(11, 13, 2, 3, "S3")
        _s_glasses(c, "A2")
    elif style == "long_headband":
        c.ellipse(12.0, 7.6, 7.2, 3.4, "H2")
        c.rect(4, 9, 6, 15, "H2"); c.vline(4, 11, 23, "H3"); c.vline(6, 11, 21, "H1")
        c.rect(15, 9, 5, 3, "H2"); c.rect(10, 4, 3, 7, "A1"); c.vline(12, 5, 10, "A2")
    elif style == "twin_odango":
        c.ellipse(9.5, 4.2, 3.4, 3.0, "H2"); c.ellipse(8.8, 3.4, 1.6, 1.4, "H1")
        c.ellipse(15.0, 4.8, 2.4, 2.2, "H3")  # far bun peeking behind!
        c.rect(10, 6, 3, 2, "A1"); c.ellipse(12.4, 8.0, 6.8, 3.0, "H2")
        c.ellipse(7.6, 12.0, 3.0, 4.2, "H3"); c.rect(15, 9, 4, 3, "H2")
    elif style == "asym_bob_clip":
        c.ellipse(12.2, 7.4, 7.4, 3.6, "H2"); c.hline(9, 15, 5, "H1")
        c.rect(5, 9, 6, 10, "H2"); c.ellipse(8.2, 18.0, 3.4, 2.4, "H3")
        c.rect(14, 9, 5, 4, "H2"); c.rect(12, 9, 3, 2, "A1")
    elif style == "sidepart_beard":
        c.ellipse(12.2, 7.2, 7.0, 3.2, "H2"); c.hline(9, 14, 5, "H1")
        c.ellipse(7.4, 11.4, 3.0, 4.2, "H3"); c.rect(11, 13, 2, 3, "S3")
        c.rect(13, 15, 7, 4, "H2"); c.hline(14, 19, 18, "H3"); c.hline(14, 18, 19, "H4")
        c.px(19, 16, "o")
    elif style == "knit_beanie":
        c.ellipse(8.2, 2.8, 2.4, 2.0, "A1"); c.px(7, 2, "w")
        c.ellipse(12.2, 6.8, 7.0, 3.8, "A2"); c.ellipse(11.0, 5.4, 3.4, 1.4, "A1")
        c.rect(6, 8, 14, 3, "A3"); c.hline(7, 19, 9, "A2")
        c.ellipse(7.6, 13.0, 3.0, 3.4, "H2"); c.rect(11, 13, 2, 3, "S3")
    elif style == "round_afro":
        c.ellipse(10.8, 9.4, 9.2, 7.4, "H2"); c.ellipse(9.2, 5.4, 4.4, 2.4, "H1")
        c.ellipse(15.2, 13.2, 4.8, 4.6, ".")
    elif style == "long_ponytail":
        c.ellipse(12.6, 7.8, 6.8, 3.2, "H2"); c.ellipse(7.8, 12.0, 3.0, 4.0, "H3")
        c.rect(15, 9, 4, 3, "H2"); c.rect(5, 6, 3, 3, "A1")
        c.ellipse(3.6, 12.6, 2.2, 6.6, "H2"); c.vline(2, 10, 18, "H3"); c.vline(4, 9, 16, "H1")
    elif style == "sun_visor":
        c.ellipse(11.8, 5.6, 5.8, 3.0, "H2"); c.px(10, 2, "H1"); c.px(14, 2, "H2")
        c.ellipse(7.6, 12.4, 3.0, 3.8, "H3"); c.rect(11, 13, 2, 3, "S3")
        c.rect(7, 8, 14, 2, "A2"); c.hline(12, 21, 9, "A1"); c.hline(12, 21, 10, "A3")
    elif style == "twin_braids_low":
        c.ellipse(12.2, 7.8, 7.0, 3.4, "H2"); c.hline(9, 15, 6, "H1")
        c.ellipse(7.6, 12.0, 3.2, 4.4, "H3"); c.rect(15, 9, 4, 3, "H2")
        c.rect(7, 15, 4, 10, "H2")
        for by in (17, 20, 23):
            c.hline(7, 10, by, "H3")
        c.rect(7, 23, 4, 2, "A1"); c.rect(7, 25, 3, 2, "H3")
    elif style == "wolf_mullet":
        c.ellipse(12.2, 6.8, 7.4, 3.8, "H2"); c.px(8, 2, "H1"); c.px(14, 2, "H2")
        c.rect(4, 9, 6, 9, "H3"); c.rect(2, 16, 6, 4, "H2"); c.px(2, 19, "H3")
        c.rect(15, 8, 5, 3, "H2"); c.rect(11, 13, 2, 3, "S3")
    elif style == "french_beret":
        c.ellipse(7.4, 13.0, 3.2, 4.2, "H2"); c.rect(11, 13, 2, 3, "S3")
        c.ellipse(10.4, 6.4, 8.2, 3.6, "A2"); c.ellipse(8.6, 5.0, 4.0, 1.5, "A1")
        c.px(10, 2, "A3"); c.hline(5, 19, 9, "A3"); c.hline(6, 18, 10, "A4")
    elif style == "pixie_cateye":
        c.ellipse(12.2, 7.6, 6.8, 3.0, "H2"); c.hline(9, 15, 6, "H1"); c.px(6, 5, "H1")
        c.ellipse(7.6, 11.4, 2.8, 3.6, "H3"); c.rect(15, 9, 4, 2, "H2")
        _s_glasses(c, "K"); c.px(19, 10, "A1")
    elif style == "buzz_sunglasses":
        c.ellipse(12.4, 8.2, 6.4, 2.8, "H2"); c.hline(9, 15, 6, "H1")
        c.rect(7, 9, 3, 5, "H3"); c.rect(11, 13, 2, 3, "S3")
        c.rect(15, 11, 5, 4, "sg2"); c.hline(11, 19, 11, "K"); c.hline(16, 18, 12, "sg1"); c.px(16, 13, "w")
    elif style == "curtain_headset":
        c.ellipse(12.0, 7.4, 7.2, 3.4, "H2"); c.ellipse(7.4, 12.0, 3.2, 4.4, "H2")
        c.rect(15, 9, 5, 3, "H2"); c.hline(9, 15, 6, "H1")
        c.rect(10, 3, 3, 2, "A2"); c.vline(10, 5, 12, "A2")
        c.rounded_rect(9, 12, 4, 5, "A1", "A4"); c.line(12, 16, 18, 16, "A4"); c.rect(18, 15, 2, 2, "A1")
    elif style == "bucket_hat":
        c.ellipse(7.4, 14.0, 3.2, 4.4, "H2"); c.rect(11, 13, 2, 3, "S3")
        c.rect(7, 3, 11, 6, "A2"); c.hline(8, 16, 3, "A1"); c.hline(7, 17, 8, "A3")
        c.rect(4, 9, 17, 2, "A2"); c.hline(3, 21, 10, "A3"); c.hline(6, 19, 9, "A1")
    elif style == "pineapple_puff":
        c.ellipse(10.6, 4.4, 6.2, 3.2, "H2"); c.ellipse(9.2, 3.2, 3.0, 1.4, "H1")
        c.rect(7, 7, 10, 2, "A1"); c.ellipse(7.6, 11.8, 3.0, 4.0, "H3")
        _s_glasses(c, "K")
    elif style == "swept_locs":
        c.ellipse(12.0, 7.2, 7.4, 3.6, "H2"); c.hline(9, 15, 5, "H1")
        c.rect(4, 9, 7, 13, "H2"); c.vline(5, 10, 21, "H3"); c.vline(8, 10, 21, "H3")
        c.rect(3, 14, 2, 8, "H3"); c.rect(15, 9, 5, 3, "H2")
    elif style == "hightop_band":
        c.rect(7, 2, 11, 5, "H2"); c.hline(7, 17, 2, "H1"); c.rect(8, 3, 8, 2, "H1")
        c.rect(7, 7, 12, 3, "A2"); c.hline(7, 18, 8, "A1"); c.hline(7, 18, 9, "A3")
        c.rect(7, 10, 3, 5, "H3"); c.rect(11, 13, 2, 3, "S3")
    elif style == "ribbon_bow":
        c.ellipse(12.2, 8.2, 7.2, 3.2, "H2"); c.ellipse(6.8, 13.8, 3.4, 6.0, "H2")
        c.rect(15, 9, 4, 3, "H2")
        c.ellipse(8.2, 4.2, 3.8, 2.4, "A2"); c.ellipse(13.6, 4.6, 3.0, 2.2, "A2")
        c.rect(10, 3, 3, 3, "A1")
    elif style == "emo_fringe":
        c.ellipse(12.0, 7.2, 7.4, 3.6, "H2"); c.ellipse(7.2, 12.2, 3.4, 4.8, "H3")
        for i in range(7):
            c.hline(14 + i // 2, 20, 8 + i, "H2")
        c.hline(15, 19, 9, "H1"); c.rect(11, 13, 2, 3, "S3")
    elif style == "low_chignon":
        c.ellipse(12.4, 7.8, 6.8, 3.2, "H2"); c.ellipse(7.8, 12.0, 3.0, 4.0, "H3")
        c.ellipse(4.6, 15.8, 3.0, 3.0, "H2"); c.px(4, 14, "H1"); c.vline(7, 14, 17, "A1")
        _s_glasses(c, "A2")
    elif style == "high_twintails":
        c.ellipse(12.2, 7.8, 7.0, 3.2, "H2"); c.rect(15, 9, 4, 3, "H2")
        c.rect(6, 7, 3, 3, "A1")
        c.ellipse(4.2, 14.5, 2.6, 6.8, "H2"); c.vline(2, 11, 20, "H3"); c.vline(4, 10, 17, "H1")
    elif style == "wavy_scarf":
        c.ellipse(12.0, 7.6, 7.2, 3.4, "H2"); c.ellipse(6.8, 13.0, 3.4, 5.4, "H2")
        c.rect(15, 9, 4, 3, "H2")
        c.rect(8, 18, 10, 4, "A2"); c.hline(9, 17, 18, "A1"); c.hline(9, 17, 21, "A3")
        c.rect(14, 21, 4, 5, "A2"); c.vline(17, 21, 25, "A3")
    elif style == "cap_backward":
        c.ellipse(8.2, 12.4, 2.8, 3.4, "H2"); c.rect(15, 9, 5, 3, "H2"); c.rect(11, 13, 2, 3, "S3")
        c.ellipse(12.6, 7.2, 6.8, 3.6, "A2"); c.ellipse(13.8, 5.8, 3.2, 1.5, "A1")
        c.rect(2, 8, 7, 2, "A3"); c.hline(2, 8, 10, "A4"); c.hline(3, 8, 8, "A2")
    elif style == "curly_mustache":
        c.ellipse(12.0, 7.0, 7.2, 3.6, "H2"); c.ellipse(8.6, 4.8, 3.0, 1.8, "H1")
        c.ellipse(7.4, 11.4, 3.0, 4.2, "H3"); c.rect(11, 13, 2, 3, "S3")
        _s_glasses(c, "K")
        c.rect(15, 15, 6, 2, "H2"); c.hline(16, 20, 15, "H1"); c.px(15, 17, "H3")
    elif style == "braid_halo":
        c.ellipse(12.2, 7.4, 7.4, 3.6, "H2")
        for bx in (8, 12, 16):
            c.rect(bx, 5, 2, 3, "H1")
        c.ellipse(6.8, 13.4, 3.4, 5.8, "H2"); c.rect(15, 9, 4, 3, "H2")
        c.rect(12, 6, 4, 4, "A2"); c.px(13, 7, "gold1"); c.px(14, 7, "gold1")
