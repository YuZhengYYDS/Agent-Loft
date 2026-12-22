import type { Bot } from '../../../../../shared/bot-types'
import type { TowerSessionRow } from './tower-sessions'
import type { TowerView } from '../tower-view-contract'

/** What actions need from the newest view; useTowerView publishes it so the two hooks do not each read the store. */
export type TowerLatest = {
  view: TowerView
  botsByRef: ReadonlyMap<string, Bot>
  /** Where each candidate session is open now, by host and key. */
  places: ReadonlyMap<string, string[]>
  sessionRows: readonly TowerSessionRow[]
  openTarget: (sessionId: string) => boolean
}

let latest: TowerLatest | null = null

export function publishTowerLatest(next: TowerLatest): () => void {
  latest = next
  return () => {
    if (latest === next) {
      latest = null
    }
  }
}

export function readTowerLatest(): TowerLatest | null {
  return latest
}
