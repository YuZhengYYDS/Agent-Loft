/** Shift traditionally forces system browser; the inversion setting instead chooses the other destination when system is already default. */
export function resolveModifierRouting(
  modifierHeld: boolean,
  openLinksInApp: boolean,
  modifierInverts: boolean
): { wantsLoft: boolean; wantsSystemBrowser: boolean } {
  if (!modifierHeld) {
    return { wantsLoft: false, wantsSystemBrowser: false }
  }
  if (!modifierInverts) {
    return { wantsLoft: false, wantsSystemBrowser: true }
  }
  return { wantsLoft: !openLinksInApp, wantsSystemBrowser: openLinksInApp }
}
