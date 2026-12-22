"""Declarative roster of all 32 original Living Pixel Tower characters (20 legacy + 12 new).

Every character has a UNIQUE silhouette hairStyle + optional accessory, diverse skin/hair/clothing
ramps, and consistent identity across icon, portrait, bust, seated-side, and seated-front views.
"""

from __future__ import annotations

LEGACY_MASCOT_IDS: tuple[str, ...] = (
    "A1", "B1", "D1", "E1", "F1", "G1", "H1", "H2", "I1", "J1",
    "K2", "L2", "M1", "N1", "O1", "P3", "Q1", "R3", "S2", "T1",
)

NEW_MASCOT_IDS: tuple[str, ...] = (
    "U1", "V1", "W1", "X1", "Y1", "Z1", "A2", "B2", "C2", "D2", "E2", "F2",
)

ALL_32_IDS: tuple[str, ...] = LEGACY_MASCOT_IDS + NEW_MASCOT_IDS

SKIN_RAMPS: dict[str, dict[str, str]] = {
    "light": {"S1": "s1", "S2": "s2", "S3": "s3", "SB": "sb"},
    "peach": {"S1": "sp1", "S2": "sp2", "S3": "sp3", "SB": "spb"},
    "warm": {"S1": "t1", "S2": "t2", "S3": "t3", "SB": "tb"},
    "olive": {"S1": "so1", "S2": "so2", "S3": "so3", "SB": "sob"},
    "brown": {"S1": "sn_1", "S2": "sn_2", "S3": "sn_3", "SB": "sn_b"},
    "espresso": {"S1": "se1", "S2": "se2", "S3": "se3", "SB": "seb"},
}


def _ramp(prefix: str, key: str) -> dict[str, str]:
    return {f"{key}1": f"{prefix}1", f"{key}2": f"{prefix}2", f"{key}3": f"{prefix}3", f"{key}4": f"{prefix}4"}


def _char(
    cid: str,
    hair_style: str,
    torso_style: str,
    skin: str,
    hair_prefix: str,
    cloth_prefix: str,
    acc: dict[str, str],
    legacy_hue_note: str,
) -> dict[str, object]:
    colors = {}
    colors.update(SKIN_RAMPS[skin])
    colors.update(_ramp(hair_prefix, "H"))
    colors.update(_ramp(cloth_prefix, "C"))
    colors.update(acc)
    colors.update({"P1": "p1", "P2": "p2", "P3": "p3"})
    return {
        "id": cid,
        "hairStyle": hair_style,
        "torsoStyle": torso_style,
        "legacy": cid in LEGACY_MASCOT_IDS,
        "designed": True,
        "legacyHueNote": legacy_hue_note,
        "colors": colors,
    }


GOLD_WHITE = {"A1": "gold1", "A2": "gold2", "A3": "w", "A4": "g"}
WHITE_HP = {"A1": "hp1", "A2": "hp2", "A3": "hp3", "A4": "hp4"}
GREEN_CAP = {"A1": "cap1", "A2": "cap2", "A3": "cap3", "A4": "cap4"}
RED_ACC = {"A1": "cRed1", "A2": "cRed2", "A3": "cRed3", "A4": "cRed4"}
GOLD_ACC = {"A1": "cE1", "A2": "cE2", "A3": "cE3", "A4": "cE4"}
MINT_ACC = {"A1": "cMnt1", "A2": "cMnt2", "A3": "cMnt3", "A4": "cMnt4"}
TAUPE_ACC = {"A1": "cTau1", "A2": "cTau2", "A3": "cTau3", "A4": "cTau4"}
BLUE_ACC = {"A1": "cBlu1", "A2": "cBlu2", "A3": "cBlu3", "A4": "cBlu4"}
PLUM_ACC = {"A1": "cPlm1", "A2": "cPlm2", "A3": "cPlm3", "A4": "cPlm4"}
TEAL_ACC = {"A1": "cD1", "A2": "cD2", "A3": "cD3", "A4": "cD4"}
RUST_ACC = {"A1": "cRus1", "A2": "cRus2", "A3": "cRus3", "A4": "cRus4"}
NAVY_ACC = {"A1": "cNvy1", "A2": "cNvy2", "A3": "cNvy3", "A4": "cNvy4"}

ROSTER_SPECS: list[dict[str, object]] = [
    # --- 5 Approved M1 Heroes ---
    _char("R3", "spiky_glasses", "blazer_star", "light", "hR", "cR", GOLD_WHITE, "M1 hero (Fable 5.2): navy spiky + glasses + purple blazer"),
    _char("L2", "wavy_headphones", "hoodie", "light", "hL", "cL", WHITE_HP, "M1 hero (Helium): purple wavy + white headphones + lavender hoodie"),
    _char("D1", "fluffy_short", "sweater", "warm", "hD", "cD", TEAL_ACC, "M1 hero (Opus5.5): chestnut fluffy + dusty teal sweater"),
    _char("N1", "high_bun", "blouse", "light", "hN", "cN", GOLD_WHITE, "M1 hero (neon4): reddish-brown high bun + coral top"),
    _char("E1", "cap_forward", "jacket", "warm", "hE", "cE", GREEN_CAP, "M1 hero (astra6.3): green cap + dark hair + amber jacket"),
    # --- 15 Remaining Legacy IDs (100% original silhouettes, honoring dominant legacy hue) ---
    _char("A1", "pompadour_round", "turtleneck", "peach", "hR", "cNvy", GOLD_WHITE, "Legacy midnight navy/cream -> pompadour + round glasses + navy turtleneck"),
    _char("B1", "long_headband", "cardigan", "olive", "hE", "cD", WHITE_HP, "Legacy ocean teal -> long straight hair + white headband + teal cardigan"),
    _char("F1", "twin_odango", "vest", "light", "hT", "cMnt", GOLD_WHITE, "Legacy pine-teal/mint -> twin side-buns + mint vest"),
    _char("G1", "asym_bob_clip", "blouse", "warm", "hP", "cN", GOLD_WHITE, "Legacy dusty rose -> asymmetrical bob + gold hair clip + coral-rose blouse"),
    _char("H1", "sidepart_beard", "vest", "olive", "hC", "cBlu", GOLD_WHITE, "Legacy steel slate-blue -> side-part + neat beard + steel-blue vest"),
    _char("H2", "knit_beanie", "hoodie", "peach", "hS", "cTau", TAUPE_ACC, "Legacy warm taupe/stone -> ribbed pom-pom beanie + taupe hoodie"),
    _char("I1", "round_afro", "turtleneck", "brown", "hY", "cE", GOLD_WHITE, "Legacy golden honey -> voluminous curly afro + honey-gold turtleneck"),
    _char("J1", "long_ponytail", "sweater", "peach", "hG", "cRus", GOLD_WHITE, "Legacy copper/terracotta -> long high ponytail + terracotta knit sweater"),
    _char("K2", "sun_visor", "jacket", "olive", "hE", "cE", GOLD_ACC, "Legacy marigold/teal -> open-crown gold sun-visor + amber jacket"),
    _char("M1", "twin_braids_low", "cardigan", "light", "hP", "cPlm", WHITE_HP, "Legacy plum-mauve/blush -> twin low braids + plum cardigan"),
    _char("O1", "wolf_mullet", "vest", "warm", "hG", "cRus", RUST_ACC, "Legacy autumn rust/orange -> spiky layered wolf-cut + rust utility vest"),
    _char("P3", "french_beret", "cardigan", "brown", "hK", "cCrm", RED_ACC, "Legacy cocoa/cream -> tilted French beret + cream-cocoa cardigan"),
    _char("Q1", "pixie_cateye", "blazer", "light", "hT", "cMnt", GOLD_WHITE, "Legacy sage-mint/slate -> cropped pixie + sharp glasses + sage blazer"),
    _char("S2", "buzz_sunglasses", "jacket", "espresso", "hE", "cBlu", BLUE_ACC, "Legacy charcoal/sky (retired) -> buzz cut + dark sunglasses + sky jacket"),
    _char("T1", "curtain_headset", "hoodie", "olive", "hC", "cChr", WHITE_HP, "Legacy slate-charcoal -> curtain bangs + boom headset mic + charcoal hoodie"),
    # --- 12 Brand-New Original Characters (U1..F2) ---
    _char("U1", "bucket_hat", "cardigan", "warm", "hD", "cCrm", MINT_ACC, "New U1: sage bucket hat + caramel curls + cream cardigan"),
    _char("V1", "pineapple_puff", "sweater", "espresso", "hE", "cPlm", GOLD_WHITE, "New V1: tall cloud-puff top curls + round glasses + plum sweater"),
    _char("W1", "swept_locs", "cardigan", "brown", "hE", "cE", GOLD_WHITE, "New W1: sweeping wavy locs + mustard cardigan"),
    _char("X1", "hightop_band", "jacket", "espresso", "hE", "cBlu", RED_ACC, "New X1: crisp flat-top fade + crimson sweatband + cobalt varsity jacket"),
    _char("Y1", "ribbon_bow", "blouse", "light", "hN", "cCrm", RED_ACC, "New Y1: oversized crimson bow headband + wavy auburn hair + cream blouse"),
    _char("Z1", "emo_fringe", "turtleneck", "peach", "hS", "cFor", GOLD_WHITE, "New Z1: sweeping side fringe + silver-ash hair + forest turtleneck"),
    _char("A2", "low_chignon", "blazer", "olive", "hD", "cTau", GOLD_WHITE, "New A2: low nape chignon + gold spectacles + camel blazer"),
    _char("B2", "high_twintails", "hoodie", "light", "hB", "cN", WHITE_HP, "New B2: wide flaring high twin-tails + berry-pink hair + coral hoodie"),
    _char("C2", "wavy_scarf", "turtleneck", "olive", "hC", "cNvy", RED_ACC, "New C2: wavy shoulder hair + cozy crimson knit scarf + indigo coat"),
    _char("D2", "cap_backward", "hoodie", "warm", "hC", "cRed", BLUE_ACC, "New D2: backward blue baseball cap + bangs + crimson hoodie"),
    _char("E2", "curly_mustache", "vest", "olive", "hS", "cFor", RED_ACC, "New E2: curly silver hair + neat mustache + oval glasses + olive vest"),
    _char("F2", "braid_halo", "blouse", "peach", "hY", "cBlu", RED_ACC, "New F2: braided crown halo + flower hairpin + periwinkle blouse"),
]

ROSTER_BY_ID: dict[str, dict[str, object]] = {entry["id"]: entry for entry in ROSTER_SPECS}  # type: ignore[misc]
assert len(ROSTER_SPECS) == 32, f"Expected 32 characters, got {len(ROSTER_SPECS)}"
assert len({e["hairStyle"] for e in ROSTER_SPECS}) == 32, "Every character must have a unique hairStyle!"
