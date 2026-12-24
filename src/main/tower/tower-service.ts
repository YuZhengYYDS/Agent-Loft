// The tower's only writer: intents run one at a time, are saved, then every window and listener is told.
import { randomUUID } from 'node:crypto'
import type { TowerCollabEvent } from '../../shared/tower/tower-collab-contract'
import { applyTowerIntent } from '../../shared/tower/tower-state-reducer'
import type {
  TowerIntent,
  TowerIntentResult,
  TowerState
} from '../../shared/tower/tower-state-contract'

export const TOWER_CHANGED_CHANNEL = 'tower:changed'
export const TOWER_COLLAB_EVENT_CHANNEL = 'tower:collab-event'

export type TowerBroadcast = {
  (channel: typeof TOWER_CHANGED_CHANNEL, state: TowerState): void
  (channel: typeof TOWER_COLLAB_EVENT_CHANNEL, event: TowerCollabEvent): void
}

export type TowerServiceDeps = {
  storage: { save(state: TowerState): Promise<void> }
  broadcast: TowerBroadcast
  now?: () => number
  newId?: () => string
  log?: (message: string, detail?: unknown) => void
  /** The state is the empty one a missing or unusable file gave, not the office as saved. */
  startedFromFallback?: boolean
  /** The fallback stands in for a file that is still there but could not be read. */
  startedFromUnreadable?: boolean
}

export class TowerService {
  private queue: Promise<unknown> = Promise.resolve()
  private disposed = false
  private fallback: boolean
  private unreadable: boolean
  private holdLogged = false
  private readonly listeners = new Set<(state: TowerState) => void>()
  private readonly now: () => number
  private readonly newId: () => string
  private readonly log: (message: string, detail?: unknown) => void

  constructor(
    private state: TowerState,
    private readonly deps: TowerServiceDeps
  ) {
    this.now = deps.now ?? Date.now
    this.newId = deps.newId ?? randomUUID
    this.log = deps.log ?? ((message, detail) => console.error(message, detail ?? ''))
    this.fallback = deps.startedFromFallback ?? false
    this.unreadable = deps.startedFromUnreadable ?? false
  }

  /** True while the state is still the empty one a missing or unusable file gave: no change saved yet. */
  startedFromFallback(): boolean {
    return this.fallback
  }

  /** The last saved state; an intent still in the queue is not in it. */
  getState(): TowerState {
    return this.state
  }

  /** Rejects when the change could not be saved; the state then stays as it was and no window is told. */
  apply(intent: TowerIntent): Promise<TowerIntentResult> {
    const run = this.queue.then(() => this.applyNext(intent))
    this.queue = run.catch(() => undefined)
    return run
  }

  /** Called in this process after each saved change; returns what stops it. */
  onChanged(listener: (state: TowerState) => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  /** Sent once to the windows open now; never kept or replayed. */
  publishCollabEvent(event: TowerCollabEvent): void {
    if (!this.disposed) {
      this.send(() => this.deps.broadcast(TOWER_COLLAB_EVENT_CHANNEL, event))
    }
  }

  /** On quit: queued intents reject and nothing more is saved or sent. */
  dispose(): void {
    this.disposed = true
  }

  private async applyNext(intent: TowerIntent): Promise<TowerIntentResult> {
    if (this.disposed) {
      throw new Error('The tower is closed')
    }
    if (this.unreadable && intent.type === 'sync-bots' && intent.byOwner !== true) {
      return this.held()
    }
    const result = applyTowerIntent(this.state, intent, { now: this.now(), newId: this.newId })
    if (!result.changed) {
      return result
    }
    try {
      await this.deps.storage.save(result.state)
    } catch (error) {
      this.log('[tower] could not save the tower state; the change was dropped', error)
      throw new Error('The tower state could not be saved', { cause: error })
    }
    this.state = result.state
    this.fallback = false
    this.unreadable = false
    this.send(() => this.deps.broadcast(TOWER_CHANGED_CHANNEL, result.state))
    for (const listener of this.listeners) {
      this.send(() => listener(result.state))
    }
    return result
  }

  // Only the owner replaces an office file this build could not read: a sync on its own would refill it.
  private held(): TowerIntentResult {
    if (!this.holdLogged) {
      this.holdLogged = true
      this.log(
        '[tower] the saved pixel office could not be read; it stays as it is until the owner opens the Pixel Office'
      )
    }
    return { state: this.state, changed: false, memberId: null, addedFloor: false, error: 'held' }
  }

  // A window closing or a listener throwing must not fail a change that is already saved.
  private send(broadcast: () => void): void {
    try {
      broadcast()
    } catch (error) {
      this.log('[tower] broadcast failed', error)
    }
  }
}
