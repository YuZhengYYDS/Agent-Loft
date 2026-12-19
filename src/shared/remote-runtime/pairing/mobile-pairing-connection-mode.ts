export type MobilePairingConnectionMode = 'automatic' | 'local-only'

export function resolveMobilePairingConnectionMode(
  _saved: MobilePairingConnectionMode | null | undefined,
  _context: { signedIn: boolean }
): MobilePairingConnectionMode {
  return 'local-only'
}

export function nextMobilePairingConnectionMode(_args: {
  current: MobilePairingConnectionMode
  previousSaved: MobilePairingConnectionMode | null | undefined
  saved: MobilePairingConnectionMode | null | undefined
  signedIn: boolean
}): MobilePairingConnectionMode {
  return 'local-only'
}

export function effectiveMobilePairingConnectionMode(_args: {
  preferred: MobilePairingConnectionMode
  signedIn: boolean
}): MobilePairingConnectionMode {
  return 'local-only'
}

export function canMintMobilePairingOffer(args: {
  connectionMode: MobilePairingConnectionMode
  signedIn: boolean
}): boolean {
  return args.connectionMode === 'local-only'
}
