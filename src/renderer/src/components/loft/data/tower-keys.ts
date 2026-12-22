/** The same key as botRefKey, for hosts the tower state holds as plain strings. */
export const towerBotKey = (hostId: string, botId: string): string => `${hostId}\u0000${botId}`

export const towerHomeKey = (hostId: string, worktreeId: string): string =>
  `${hostId}\u0000${worktreeId}`

/** What a session candidate is picked by: host, workspace and session together, since entity ids repeat across hosts. */
export const towerSelectionKey = (hostId: string, worktreeId: string, sessionKey: string): string =>
  JSON.stringify([hostId, worktreeId, sessionKey])

/** The session key inside a selection key; null when it is not one. */
export function towerSelectionSessionKey(selection: string): string | null {
  try {
    const parsed: unknown = JSON.parse(selection)
    return Array.isArray(parsed) && parsed.length === 3 && typeof parsed[2] === 'string'
      ? parsed[2]
      : null
  } catch {
    return null
  }
}
