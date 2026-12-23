import type { BotsKeyboardCycleEntry } from './bots-keyboard-cycle-entries'

const NO_ENTRIES: readonly BotsKeyboardCycleEntry[] = []

let published: { owner: symbol; read: () => readonly BotsKeyboardCycleEntry[] } | null = null

/** The mounted Office section's row on screen, read at key press so folds and membership updates apply. */
export function publishOfficeKeyboardCycleEntries(
  owner: symbol,
  read: () => readonly BotsKeyboardCycleEntry[]
): void {
  published = { owner, read }
}

/** Only the publisher clears, so a remounting section cannot wipe its successor's entry. */
export function clearOfficeKeyboardCycleEntries(owner: symbol): void {
  if (published?.owner === owner) {
    published = null
  }
}

export function readOfficeKeyboardCycleEntries(): readonly BotsKeyboardCycleEntry[] {
  return published?.read() ?? NO_ENTRIES
}
