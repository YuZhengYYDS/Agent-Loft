/** The same key as botRefKey, for hosts the tower state holds as plain strings. */
export const towerBotKey = (hostId: string, botId: string): string => `${hostId}\u0000${botId}`

export const towerHomeKey = (hostId: string, worktreeId: string): string =>
  `${hostId}\u0000${worktreeId}`
