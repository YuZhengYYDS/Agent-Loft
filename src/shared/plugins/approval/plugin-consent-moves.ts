/** Written by the 1.8.0 plugin re-hash under `<userData>/plugins`: per plugin key, the consent
 *  fingerprint of its 1.7.x install and the one the re-hashed install has. */
export const PLUGIN_CONSENT_MOVES_FILE = 'agent-loft-plugin-consent-moves.json'

export type PluginConsentMoves = Record<string, { from: string; to: string }>

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

export function parsePluginConsentMoves(value: unknown): PluginConsentMoves {
  const moves: PluginConsentMoves = {}
  if (!isRecord(value) || value.version !== 1 || !isRecord(value.moves)) {
    return moves
  }
  for (const [key, move] of Object.entries(value.moves)) {
    if (isRecord(move) && typeof move.from === 'string' && typeof move.to === 'string') {
      moves[key] = { from: move.from, to: move.to }
    }
  }
  return moves
}

/** Moves only a consent that still names the 1.7.x fingerprint; returns whether any changed. */
export function applyPluginConsentMoves(
  consents: Record<string, unknown>,
  moves: PluginConsentMoves
): boolean {
  let changed = false
  for (const [key, { from, to }] of Object.entries(moves)) {
    if (consents[key] === from) {
      consents[key] = to
      changed = true
    }
  }
  return changed
}
