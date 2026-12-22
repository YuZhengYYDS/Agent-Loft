"""Composable 16-bit pixel outfit layers for all 9 BOT_AVATAR_OUTFITS.

Each outfit builds transparent overlay canvases for:
  - icon (16x16): head + torso combined overlay
  - portrait (32x32, y=1): separate torso and head overlays (head reused on seated-front at y+2!)
  - bust (48x48, y=2): separate torso and head overlays
  - seated-right (28x40): separate torso and head overlays (torso drawn BEFORE front arms!)
  - seated-front (32x40): torso overlay (head reuses portrait head at y+2!)

Outfits with headwear specify per-view crownClipY to neatly tuck tall hair/buns/caps
underneath the hat while preserving faces, glasses, beards, and lower side hair.
"""

from __future__ import annotations

from pixel_canvas import PixelCanvas

OUTFIT_IDS: tuple[str, ...] = (
    "tie",
    "detective",
    "hard-hat",
    "reviewer",
    "night-shift",
    "artist",
    "scientist",
    "party",
    "security",
)

FULL_HAT_CLIP = {"icon": 7, "portrait": 14, "bust": 19, "seatedRight": 11}
CONE_HAT_CLIP = {"icon": 3, "portrait": 6, "bust": 9, "seatedRight": 5}
GOGGLE_CLIP = {"icon": 0, "portrait": 0, "bust": 0, "seatedRight": 0}


def _build_icon_outfit(oid: str) -> tuple[PixelCanvas, PixelCanvas]:
    torso = PixelCanvas(16, 16)
    head = PixelCanvas(16, 16)
    if oid == "tie":
        # Drawn in head layer (after hair) so C2's scarf collar + tail stay intact while the tie pops at 16x16.
        head.rect(6, 14, 4, 2, "w")
        head.px(7, 14, "cRed1"); head.px(8, 14, "cRed2")
        head.px(7, 15, "gold1"); head.px(8, 15, "cRed3")
    elif oid == "detective":
        head.ellipse(8.0, 4.4, 5.2, 2.4, "cTau2")
        head.hline(5, 10, 3, "cTau1")
        head.hline(3, 12, 6, "cTau3")
        head.hline(2, 13, 7, "cTau4")
        torso.rect(4, 14, 8, 2, "cTau2")
        torso.hline(6, 9, 14, "cTau4")
    elif oid == "hard-hat":
        head.ellipse(8.0, 4.4, 5.4, 2.6, "cE2")
        head.hline(5, 10, 2, "cE1")
        head.vline(8, 2, 5, "cE1")
        head.hline(2, 13, 6, "cE1")
        head.hline(3, 12, 7, "cE3")
        torso.rect(5, 14, 6, 2, "cE2")
        torso.px(6, 14, "w"); torso.px(9, 14, "w")
    elif oid == "reviewer":
        head.hline(4, 11, 8, "wn3")
        head.box(4, 8, 4, 3, "wn3", "gl1"); head.box(8, 8, 4, 3, "wn3", "gl1")
        head.px(6, 9, "K"); head.px(9, 9, "K")
        torso.rect(5, 14, 6, 2, "cNvy2"); torso.hline(7, 8, 14, "w"); torso.px(10, 14, "cRed1")
    elif oid == "night-shift":
        head.ellipse(8.0, 4.6, 5.2, 2.6, "cNvy2")
        head.hline(5, 10, 3, "cNvy1")
        head.hline(3, 12, 6, "cNvy3")
        head.px(10, 5, "gold1")
        torso.rect(4, 13, 8, 3, "cChr2"); torso.hline(5, 10, 13, "cChr1")
    elif oid == "artist":
        head.ellipse(7.0, 4.2, 5.6, 2.4, "cRed2")
        head.ellipse(5.8, 3.2, 2.6, 1.2, "cRed1")
        head.px(7, 1, "cRed3"); head.hline(3, 12, 6, "cRed3")
        torso.rect(5, 14, 6, 2, "cCrm2"); torso.hline(6, 9, 14, "cRed2"); torso.px(8, 15, "gold1")
    elif oid == "scientist":
        head.box(4, 5, 4, 3, "ch2", "gl1"); head.box(8, 5, 4, 3, "ch2", "gl1")
        head.px(5, 6, "w"); head.px(9, 6, "w")
        torso.rect(4, 14, 8, 2, "cCrm1"); torso.px(7, 14, "cD2"); torso.px(10, 14, "cMnt2")
    elif oid == "party":
        head.px(8, 0, "gold1")
        head.rect(7, 1, 2, 2, "cR2"); head.rect(6, 3, 4, 2, "cR1"); head.hline(5, 10, 5, "gold2")
        head.hline(6, 9, 3, "gold1")
        torso.rect(6, 14, 4, 2, "cRed2"); torso.px(7, 14, "cRed1"); torso.px(8, 14, "cRed1")
    elif oid == "security":
        head.rect(4, 2, 8, 4, "cNvy2"); head.hline(5, 10, 2, "cNvy1")
        head.px(7, 4, "gold1"); head.px(8, 4, "gold1")
        head.hline(3, 13, 6, "K"); head.hline(4, 13, 7, "ch3")
        torso.rect(4, 14, 8, 2, "cNvy3"); torso.px(7, 14, "K"); torso.px(10, 14, "gold1")
    return torso, head


def _build_portrait_outfit(oid: str, y: int = 1) -> tuple[PixelCanvas, PixelCanvas]:
    torso = PixelCanvas(32, 32)
    head = PixelCanvas(32, 32)
    if oid == "tie":
        torso.rect(11, 23 + y, 10, 9 - y, "w")
        torso.rect(11, 23 + y, 3, 3, "cCrm2"); torso.rect(18, 23 + y, 3, 3, "cCrm2")
        torso.rect(14, 24 + y, 4, 2, "cRed2"); torso.hline(15, 16, 24 + y, "cRed1")
        torso.rect(15, 26 + y, 2, 6 - y, "cRed2"); torso.vline(15, 26 + y, 31, "cRed1")
        torso.hline(15, 17, 28 + y, "gold1")
    elif oid == "detective":
        head.ellipse(16.0, 8.2 + y, 8.2, 4.2, "cTau2"); head.ellipse(14.0, 6.6 + y, 4.2, 1.6, "cTau1")
        head.hline(10, 21, 9 + y, "cTau4"); head.hline(10, 21, 10 + y, "cTau3")
        head.rect(6, 11 + y, 20, 2, "cTau2"); head.hline(5, 26, 12 + y, "cTau3"); head.hline(7, 24, 11 + y, "cTau1")
        head.px(16, 3 + y, "cTau3")
        # Trench lapels + gold magnifying lapel pin
        torso.rect(6, 24 + y, 20, 8 - y, "cTau2"); torso.rect(7, 25 + y, 4, 7 - y, "cTau1")
        torso.rect(21, 25 + y, 5, 7 - y, "cTau3"); torso.rect(12, 23 + y, 8, 9 - y, "cTau4")
        torso.rect(13, 23 + y, 6, 4, "w")
        torso.line(10, 23 + y, 14, 31, "cTau3"); torso.line(21, 23 + y, 17, 31, "cTau3")
        torso.box(19, 26 + y, 3, 3, "gold1", "gl1"); torso.px(21, 29 + y, "gold2")
    elif oid == "hard-hat":
        head.ellipse(16.0, 8.4 + y, 8.4, 4.6, "cE2"); head.ellipse(13.8, 6.4 + y, 4.2, 1.8, "cE1")
        head.rect(15, 3 + y, 2, 7, "cE1"); head.vline(17, 4 + y, 9 + y, "cE3")
        head.rect(6, 11 + y, 20, 2, "cE1"); head.hline(5, 26, 12 + y, "cE3"); head.hline(7, 24, 13 + y, "cE4")
        # High-vis safety vest
        torso.rect(7, 24 + y, 18, 8 - y, "cE2"); torso.rect(12, 23 + y, 8, 9 - y, "ch3")
        torso.rect(8, 25 + y, 3, 7 - y, "cE1"); torso.rect(21, 25 + y, 3, 7 - y, "cE1")
        torso.hline(7, 11, 28 + y, "w"); torso.hline(20, 24, 28 + y, "w")
        torso.hline(7, 11, 29 + y, "g"); torso.hline(20, 24, 29 + y, "g")
    elif oid == "reviewer":
        # Sleek warm tortoiseshell half-rim reading glasses + red pen tucked behind ear
        head.box(9, 13 + y, 6, 4, "wn3", "gl1"); head.box(17, 13 + y, 6, 4, "wn3", "gl1")
        head.hline(15, 16, 14 + y, "wn2"); head.px(11, 14 + y, "w"); head.px(18, 14 + y, "w")
        head.rect(12, 15 + y, 2, 2, "K"); head.rect(19, 15 + y, 2, 2, "K")
        head.line(22, 12 + y, 25, 10 + y, "cRed2"); head.px(25, 10 + y, "gold1")
        # Smart navy reviewer vest + white collar + red/gold pens in pocket
        torso.rect(7, 24 + y, 18, 8 - y, "cNvy2"); torso.rect(12, 23 + y, 8, 5, "w")
        torso.rect(13, 25 + y, 6, 7 - y, "cNvy3"); torso.vline(16, 26 + y, 31, "cNvy4")
        torso.rect(19, 27 + y, 4, 3, "cNvy3"); torso.px(20, 26 + y, "cRed1"); torso.px(22, 26 + y, "gold1")
    elif oid == "night-shift":
        # Cozy dark-indigo slouch beanie + glowing crescent pin
        head.ellipse(16.0, 8.2 + y, 8.2, 4.4, "cNvy2"); head.ellipse(13.8, 6.4 + y, 4.0, 1.8, "cNvy1")
        head.rect(7, 10 + y, 18, 3, "cNvy3"); head.hline(8, 23, 11 + y, "cNvy2")
        for rx in range(9, 23, 3):
            head.vline(rx, 10 + y, 12 + y, "cNvy4")
        head.px(20, 10 + y, "gold1"); head.px(21, 11 + y, "gold1")
        # Cozy charcoal knit scarf + warm coffee mug badge
        torso.rect(7, 24 + y, 18, 8 - y, "cChr2"); torso.rect(8, 25 + y, 4, 7 - y, "cChr1")
        torso.rect(9, 22 + y, 14, 4, "cNvy2"); torso.hline(10, 21, 22 + y, "cNvy1")
        torso.rect(19, 27 + y, 3, 3, "w"); torso.px(22, 28 + y, "g"); torso.px(20, 26 + y, "gold1")
    elif oid == "artist":
        head.ellipse(13.8, 7.6 + y, 9.4, 3.8, "cRed2"); head.ellipse(11.4, 6.2 + y, 4.6, 1.6, "cRed1")
        head.rect(14, 3 + y, 2, 2, "cRed3"); head.rect(7, 10 + y, 18, 3, "cRed3"); head.hline(8, 23, 12 + y, "cRed4")
        # Painter's smock + bright crimson neckerchief + paint dabs
        torso.rect(7, 24 + y, 18, 8 - y, "cCrm2"); torso.rect(8, 25 + y, 4, 7 - y, "cCrm1")
        torso.rect(11, 23 + y, 10, 3, "cRed2"); torso.rect(14, 25 + y, 4, 3, "cRed1")
        torso.px(10, 28 + y, "cBlu1"); torso.px(20, 28 + y, "gold1"); torso.px(22, 29 + y, "cMnt1")
    elif oid == "scientist":
        # Protective round lab goggles perched cleanly on forehead!
        head.hline(7, 24, 10 + y, "ch3")
        head.rounded_rect(9, 8 + y, 6, 4, "gl1", "ch2"); head.rounded_rect(17, 8 + y, 6, 4, "gl1", "ch2")
        head.px(11, 9 + y, "w"); head.px(19, 9 + y, "w"); head.hline(15, 16, 10 + y, "ch3")
        # Crisp white lab coat + mint shirt + pocket pens
        torso.rect(6, 24 + y, 20, 8 - y, "cCrm1"); torso.rect(21, 25 + y, 5, 7 - y, "cCrm2")
        torso.rect(13, 23 + y, 6, 9 - y, "cD2"); torso.vline(12, 24 + y, 31, "cCrm3"); torso.vline(19, 24 + y, 31, "cCrm3")
        torso.rect(20, 27 + y, 4, 3, "cCrm3"); torso.px(21, 26 + y, "cBlu2"); torso.px(22, 26 + y, "cMnt2")
    elif oid == "party":
        # Festive striped cone hat + gold pom-pom (centered at x=16, y=3..9 -> >=2px top margin!)
        head.ellipse(16.0, 3.4 + y, 1.8, 1.4, "gold1"); head.px(15, 3 + y, "w")
        head.rect(15, 4 + y, 2, 2, "cR2"); head.rect(14, 6 + y, 4, 2, "cR1")
        head.rect(12, 8 + y, 8, 2, "cR2"); head.rect(11, 10 + y, 10, 2, "gold2")
        head.hline(14, 17, 6 + y, "gold1"); head.hline(12, 19, 9 + y, "cN1")
        # Festive coral bow tie + confetti pin
        torso.rect(12, 24 + y, 3, 3, "cRed2"); torso.rect(17, 24 + y, 3, 3, "cRed2")
        torso.rect(15, 25 + y, 2, 2, "gold1"); torso.px(13, 25 + y, "cRed1"); torso.px(18, 25 + y, "cRed1")
        torso.px(21, 27 + y, "gold1"); torso.px(22, 28 + y, "cBlu1"); torso.px(10, 28 + y, "cMnt1")
    elif oid == "security":
        # Crisp dark-navy officer peaked cap + gold badge + glossy visor
        head.rect(8, 5 + y, 16, 6, "cNvy2"); head.hline(9, 22, 5 + y, "cNvy1")
        head.rect(14, 7 + y, 4, 3, "gold1"); head.hline(15, 16, 9 + y, "gold2")
        head.rect(7, 10 + y, 18, 2, "K"); head.rect(8, 11 + y, 17, 2, "ch3"); head.hline(12, 22, 11 + y, "ch1")
        # Dark-navy uniform + black tie + gleaming gold chest shield
        torso.rect(6, 24 + y, 20, 8 - y, "cNvy3"); torso.rect(7, 25 + y, 4, 7 - y, "cNvy2")
        torso.rect(13, 23 + y, 6, 9 - y, "cBlu1"); torso.rect(15, 24 + y, 2, 8 - y, "K")
        torso.rect(19, 26 + y, 4, 3, "gold1"); torso.hline(20, 21, 28 + y, "gold2")
        torso.hline(7, 10, 24 + y, "gold2"); torso.hline(21, 24, 24 + y, "gold2")
    return torso, head


def _build_bust_outfit(oid: str, y: int = 2) -> tuple[PixelCanvas, PixelCanvas]:
    torso = PixelCanvas(48, 48)
    head = PixelCanvas(48, 48)
    if oid == "tie":
        torso.rect(18, 30 + y, 12, 18 - y, "w")
        torso.rect(17, 30 + y, 4, 4, "cCrm2"); torso.rect(27, 30 + y, 4, 4, "cCrm2")
        torso.rect(22, 32 + y, 4, 3, "cRed2"); torso.hline(23, 24, 32 + y, "cRed1")
        torso.rect(22, 35 + y, 4, 13 - y, "cRed2"); torso.vline(23, 35 + y, 47, "cRed1")
        torso.hline(22, 25, 39 + y, "gold1")
    elif oid == "detective":
        head.ellipse(24.0, 11.2 + y, 12.2, 6.2, "cTau2"); head.ellipse(21.0, 8.8 + y, 6.0, 2.4, "cTau1")
        head.rect(14, 13 + y, 20, 3, "cTau4"); head.hline(15, 32, 14 + y, "cTau3")
        head.rect(9, 15 + y, 30, 3, "cTau2"); head.hline(7, 40, 17 + y, "cTau3"); head.hline(10, 37, 15 + y, "cTau1")
        head.rect(23, 4 + y, 2, 2, "cTau3")
        torso.rect(10, 32 + y, 28, 16 - y, "cTau2"); torso.rect(11, 33 + y, 6, 15 - y, "cTau1")
        torso.rect(32, 33 + y, 6, 15 - y, "cTau3"); torso.rect(19, 30 + y, 10, 18 - y, "cTau4")
        torso.rect(20, 30 + y, 8, 6, "w")
        for i in range(11):
            torso.hline(16 + i // 2, 19 + i // 2, 31 + y + i, "cTau3")
            torso.hline(29 - i // 2, 32 - i // 2, 31 + y + i, "cTau3")
        torso.box(29, 36 + y, 4, 4, "gold1", "gl1"); torso.line(32, 39 + y, 34, 41 + y, "gold2")
    elif oid == "hard-hat":
        head.ellipse(24.0, 11.4 + y, 12.4, 6.6, "cE2"); head.ellipse(20.8, 8.6 + y, 6.0, 2.6, "cE1")
        head.rect(22, 4 + y, 4, 10, "cE1"); head.vline(26, 5 + y, 13 + y, "cE3")
        head.rect(9, 15 + y, 30, 3, "cE1"); head.hline(8, 39, 17 + y, "cE3"); head.hline(10, 37, 18 + y, "cE4")
        torso.rect(11, 32 + y, 26, 16 - y, "cE2"); torso.rect(19, 30 + y, 10, 18 - y, "ch3")
        torso.rect(12, 33 + y, 5, 15 - y, "cE1"); torso.rect(31, 33 + y, 5, 15 - y, "cE1")
        torso.rect(11, 38 + y, 8, 2, "w"); torso.rect(29, 38 + y, 8, 2, "w")
        torso.hline(11, 18, 40 + y, "g"); torso.hline(29, 36, 40 + y, "g")
    elif oid == "reviewer":
        head.box(15, 17 + y, 8, 5, "wn3", "gl1"); head.box(25, 17 + y, 8, 5, "wn3", "gl1")
        head.hline(23, 24, 19 + y, "wn2"); head.rect(18, 19 + y, 3, 3, "K"); head.rect(27, 19 + y, 3, 3, "K")
        head.px(17, 18 + y, "w"); head.px(26, 18 + y, "w")
        head.line(33, 16 + y, 37, 13 + y, "cRed2"); head.px(37, 13 + y, "gold1")
        torso.rect(11, 32 + y, 26, 16 - y, "cNvy2"); torso.rect(19, 30 + y, 10, 8, "w")
        torso.rect(20, 34 + y, 8, 14 - y, "cNvy3"); torso.vline(24, 35 + y, 47, "cNvy4")
        torso.rect(29, 37 + y, 6, 4, "cNvy3"); torso.rect(30, 35 + y, 2, 2, "cRed1"); torso.rect(33, 35 + y, 2, 2, "gold1")
    elif oid == "night-shift":
        head.ellipse(24.0, 11.4 + y, 12.2, 6.4, "cNvy2"); head.ellipse(20.6, 8.8 + y, 5.8, 2.4, "cNvy1")
        head.rect(11, 14 + y, 26, 4, "cNvy3"); head.hline(12, 35, 15 + y, "cNvy2")
        for rx in range(13, 35, 4):
            head.vline(rx, 14 + y, 17 + y, "cNvy4")
        head.rect(29, 14 + y, 2, 2, "gold1"); head.px(31, 15 + y, "gold1")
        torso.rect(11, 32 + y, 26, 16 - y, "cChr2"); torso.rect(12, 33 + y, 6, 15 - y, "cChr1")
        torso.rect(14, 29 + y, 20, 5, "cNvy2"); torso.hline(15, 32, 29 + y, "cNvy1")
        torso.rect(29, 37 + y, 5, 5, "w"); torso.rect(34, 38 + y, 2, 3, "g"); torso.px(31, 35 + y, "gold1")
    elif oid == "artist":
        head.ellipse(20.8, 10.2 + y, 13.8, 5.6, "cRed2"); head.ellipse(17.2, 8.0 + y, 6.8, 2.4, "cRed1")
        head.rect(21, 3 + y, 3, 3, "cRed3"); head.rect(11, 14 + y, 26, 4, "cRed3"); head.hline(12, 35, 17 + y, "cRed4")
        torso.rect(11, 32 + y, 26, 16 - y, "cCrm2"); torso.rect(12, 33 + y, 6, 15 - y, "cCrm1")
        torso.rect(16, 30 + y, 16, 5, "cRed2"); torso.rect(21, 34 + y, 6, 5, "cRed1")
        torso.rect(14, 39 + y, 2, 2, "cBlu1"); torso.rect(30, 38 + y, 2, 2, "gold1"); torso.rect(33, 41 + y, 2, 2, "cMnt1")
    elif oid == "scientist":
        head.rect(11, 13 + y, 26, 2, "ch3")
        head.rounded_rect(14, 10 + y, 9, 6, "gl1", "ch2"); head.rounded_rect(25, 10 + y, 9, 6, "gl1", "ch2")
        head.rect(16, 11 + y, 2, 2, "w"); head.rect(27, 11 + y, 2, 2, "w"); head.hline(23, 24, 13 + y, "ch3")
        torso.rect(10, 32 + y, 28, 16 - y, "cCrm1"); torso.rect(32, 33 + y, 6, 15 - y, "cCrm2")
        torso.rect(20, 30 + y, 8, 18 - y, "cD2"); torso.vline(19, 31 + y, 47, "cCrm3"); torso.vline(28, 31 + y, 47, "cCrm3")
        torso.rect(30, 37 + y, 6, 5, "cCrm3"); torso.rect(31, 35 + y, 2, 2, "cBlu2"); torso.rect(33, 35 + y, 2, 2, "cMnt2")
    elif oid == "party":
        head.ellipse(24.0, 4.4 + y, 2.6, 2.0, "gold1"); head.px(23, 4 + y, "w")
        head.rect(22, 6 + y, 4, 3, "cR2"); head.rect(20, 9 + y, 8, 3, "cR1")
        head.rect(18, 12 + y, 12, 3, "cR2"); head.rect(16, 15 + y, 16, 2, "gold2")
        head.hline(20, 27, 9 + y, "gold1"); head.hline(18, 29, 13 + y, "cN1")
        torso.rect(18, 32 + y, 5, 4, "cRed2"); torso.rect(25, 32 + y, 5, 4, "cRed2")
        torso.rect(23, 33 + y, 2, 3, "gold1"); torso.px(19, 33 + y, "cRed1"); torso.px(27, 33 + y, "cRed1")
        torso.rect(31, 37 + y, 2, 2, "gold1"); torso.rect(34, 39 + y, 2, 2, "cBlu1"); torso.rect(14, 38 + y, 2, 2, "cMnt1")
    elif oid == "security":
        head.rect(12, 6 + y, 24, 9, "cNvy2"); head.hline(13, 34, 6 + y, "cNvy1")
        head.rect(21, 9 + y, 6, 4, "gold1"); head.hline(22, 25, 12 + y, "gold2")
        head.rect(11, 14 + y, 26, 3, "K"); head.rect(13, 16 + y, 24, 2, "ch3"); head.hline(18, 33, 16 + y, "ch1")
        torso.rect(10, 32 + y, 28, 16 - y, "cNvy3"); torso.rect(11, 33 + y, 6, 15 - y, "cNvy2")
        torso.rect(20, 30 + y, 8, 18 - y, "cBlu1"); torso.rect(23, 31 + y, 2, 17 - y, "K")
        torso.rect(29, 36 + y, 6, 4, "gold1"); torso.hline(30, 33, 39 + y, "gold2")
        torso.rect(11, 31 + y, 5, 2, "gold2"); torso.rect(32, 31 + y, 5, 2, "gold2")
    return torso, head


def _build_seated_right_outfit(oid: str) -> tuple[PixelCanvas, PixelCanvas]:
    torso = PixelCanvas(28, 40)
    head = PixelCanvas(28, 40)
    if oid == "tie":
        torso.rect(14, 20, 4, 9, "w")
        torso.rect(16, 21, 2, 7, "cRed2"); torso.vline(16, 21, 27, "cRed1"); torso.hline(16, 17, 24, "gold1")
        # Foreground tie strip below scarf collar (after hair, before arms) so C2+tie is visible in every pose.
        head.rect(15, 22, 3, 4, "w")
        head.rect(16, 22, 2, 4, "cRed2"); head.vline(16, 22, 25, "cRed1"); head.hline(16, 17, 24, "gold1")
    elif oid == "detective":
        head.ellipse(12.2, 7.2, 7.0, 3.8, "cTau2"); head.ellipse(10.8, 5.8, 3.4, 1.5, "cTau1")
        head.hline(6, 18, 9, "cTau4"); head.rect(4, 9, 17, 2, "cTau2"); head.hline(4, 21, 10, "cTau3")
        torso.rect(6, 20, 12, 10, "cTau2"); torso.rect(7, 21, 4, 8, "cTau1"); torso.rect(14, 20, 4, 3, "cTau4")
        torso.px(16, 24, "gold1")
    elif oid == "hard-hat":
        head.ellipse(12.2, 7.4, 7.0, 4.0, "cE2"); head.ellipse(10.8, 5.6, 3.4, 1.6, "cE1")
        head.rect(11, 3, 2, 6, "cE1"); head.rect(5, 9, 16, 2, "cE1"); head.hline(5, 21, 10, "cE3")
        torso.rect(6, 20, 12, 10, "cE2"); torso.rect(7, 21, 4, 8, "cE1")
        torso.hline(6, 17, 25, "w"); torso.hline(6, 17, 26, "g")
    elif oid == "reviewer":
        head.box(15, 11, 5, 4, "wn3", "gl1"); head.hline(11, 15, 12, "wn2")
        head.rect(17, 12, 2, 2, "K"); head.px(16, 12, "w")
        head.line(10, 12, 14, 10, "cRed2"); head.px(10, 12, "gold1")
        torso.rect(6, 20, 12, 10, "cNvy2"); torso.rect(14, 20, 4, 3, "w")
        torso.px(15, 24, "cRed1"); torso.px(16, 24, "gold1")
    elif oid == "night-shift":
        head.ellipse(12.2, 7.2, 7.0, 3.8, "cNvy2"); head.ellipse(10.8, 5.6, 3.2, 1.5, "cNvy1")
        head.rect(5, 8, 14, 3, "cNvy3"); head.hline(6, 18, 9, "cNvy2"); head.px(15, 9, "gold1")
        torso.rect(6, 20, 12, 10, "cChr2"); torso.rect(8, 18, 10, 3, "cNvy2"); torso.hline(9, 17, 18, "cNvy1")
    elif oid == "artist":
        head.ellipse(10.4, 6.4, 8.0, 3.6, "cRed2"); head.ellipse(8.8, 5.2, 3.8, 1.4, "cRed1")
        head.px(10, 2, "cRed3"); head.rect(5, 9, 14, 2, "cRed3")
        torso.rect(6, 20, 12, 10, "cCrm2"); torso.rect(7, 21, 4, 8, "cCrm1")
        torso.rect(10, 19, 8, 3, "cRed2"); torso.px(15, 25, "cBlu1"); torso.px(13, 27, "gold1")
    elif oid == "scientist":
        head.hline(6, 18, 9, "ch3"); head.rounded_rect(14, 7, 5, 4, "gl1", "ch2"); head.px(15, 8, "w")
        torso.rect(6, 20, 12, 10, "cCrm1"); torso.rect(14, 20, 4, 9, "cD2")
        torso.vline(13, 21, 29, "cCrm3"); torso.px(15, 24, "cMnt2")
    elif oid == "party":
        head.ellipse(12.0, 1.8, 1.5, 1.1, "gold1")
        head.rect(11, 2, 2, 2, "cR2"); head.rect(10, 4, 4, 2, "cR1"); head.rect(9, 6, 6, 2, "gold2")
        head.hline(10, 13, 4, "gold1")
        torso.rect(14, 20, 4, 3, "cRed2"); torso.px(15, 21, "gold1"); torso.px(13, 24, "cBlu1")
    elif oid == "security":
        head.rect(6, 4, 12, 5, "cNvy2"); head.hline(7, 16, 4, "cNvy1")
        head.rect(15, 6, 3, 2, "gold1"); head.rect(6, 9, 15, 2, "K"); head.hline(12, 21, 10, "ch3")
        torso.rect(6, 20, 12, 10, "cNvy3"); torso.rect(7, 21, 4, 8, "cNvy2")
        torso.rect(15, 20, 3, 8, "cBlu1"); torso.vline(16, 21, 28, "K"); torso.rect(13, 23, 3, 2, "gold1")
    return torso, head


def _build_seated_front_torso(oid: str) -> PixelCanvas:
    c = PixelCanvas(32, 40)
    pt, _ = _build_portrait_outfit(oid, y=1)
    c.blit(pt, 0, 2)
    # Extend lower coat/vest cleanly down to desk edge y=33..38
    if oid == "tie":
        c.rect(13, 33, 6, 6, "w"); c.rect(15, 33, 2, 6, "cRed2"); c.vline(15, 33, 38, "cRed1")
    elif oid == "detective":
        c.rect(7, 33, 18, 6, "cTau2"); c.rect(13, 33, 6, 6, "cTau4")
    elif oid == "hard-hat":
        c.rect(7, 33, 18, 6, "cE2"); c.rect(13, 33, 6, 6, "ch3")
    elif oid == "reviewer":
        c.rect(7, 33, 18, 6, "cNvy2"); c.rect(13, 33, 6, 6, "cNvy3")
    elif oid == "night-shift":
        c.rect(7, 33, 18, 6, "cChr2"); c.rect(8, 33, 4, 6, "cChr1")
    elif oid == "artist":
        c.rect(7, 33, 18, 6, "cCrm2"); c.rect(8, 33, 4, 6, "cCrm1")
    elif oid == "scientist":
        c.rect(7, 33, 18, 6, "cCrm1"); c.rect(13, 33, 6, 6, "cD2")
    elif oid == "security":
        c.rect(7, 33, 18, 6, "cNvy3"); c.rect(13, 33, 6, 6, "cBlu1"); c.rect(15, 33, 2, 6, "K")
    return c


def build_all_outfits() -> dict[str, dict[str, object]]:
    outfits: dict[str, dict[str, object]] = {}
    clip_map = {
        "tie": GOGGLE_CLIP,
        "detective": FULL_HAT_CLIP,
        "hard-hat": FULL_HAT_CLIP,
        "reviewer": GOGGLE_CLIP,
        "night-shift": FULL_HAT_CLIP,
        "artist": FULL_HAT_CLIP,
        "scientist": GOGGLE_CLIP,
        "party": CONE_HAT_CLIP,
        "security": FULL_HAT_CLIP,
    }
    for oid in OUTFIT_IDS:
        ic_t, ic_h = _build_icon_outfit(oid)
        pt_t, pt_h = _build_portrait_outfit(oid, y=1)
        bs_t, bs_h = _build_bust_outfit(oid, y=2)
        sr_t, sr_h = _build_seated_right_outfit(oid)
        sf_t = _build_seated_front_torso(oid)
        outfits[oid] = {
            "crownClipY": clip_map[oid],
            "iconTorso": ic_t.encode(),
            "iconHead": ic_h.encode(),
            "portraitTorso": pt_t.encode(),
            "portraitHead": pt_h.encode(),
            "bustTorso": bs_t.encode(),
            "bustHead": bs_h.encode(),
            "seatedRightTorso": sr_t.encode(),
            "seatedRightHead": sr_h.encode(),
            "seatedFrontTorso": sf_t.encode(),
        }
    return outfits
