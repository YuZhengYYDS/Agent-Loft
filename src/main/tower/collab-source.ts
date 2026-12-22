// Living Pixel Tower: turns facts the orchestration database and the bot items already recorded
// into collaboration events. Nothing is invented: a fact with no stored source gives no event.
import type { BotChangeScope } from '../../shared/bots/bot-change-scope'
import { LOCAL_EXECUTION_HOST_ID } from '../../shared/execution-host/execution-host'
import type { OrchestrationDb } from '../runtime/orchestration/db/orchestration-db'
import type { BotItemDoneEvent } from '../bots/bot-item-done-events'
import { walkItemDoneEvents, type TowerCollabItemReader } from './collab-item-done'
import {
  TOWER_COLLAB_PLAYED_ID_LIMIT,
  type TowerCollabMarks,
  type TowerCollabMarksStorage
} from './collab-marks'
import {
  towerCollabDraft,
  towerCollabObservationId,
  type TowerCollabDraft
} from './collab-orchestration-drafts'
import type { TowerCollabObservation } from './collab-orchestration-hook'
import type { HandleToBotDeps } from './handle-to-bot'
import type { TowerService } from './tower-service'

export type TowerCollabSourceDeps = {
  tower: Pick<TowerService, 'getState' | 'publishCollabEvent'>
  bots: HandleToBotDeps
  marks: TowerCollabMarksStorage
  /** This computer's bot items; null while this profile has no items file. */
  items: () => Promise<TowerCollabItemReader | null>
  /** Whether a window asked for the events now; with none, nothing is queued or read. */
  listening: () => boolean
  /** Runs the reads after the write that was observed has returned. */
  defer?: (run: () => void) => void
  /** Runs them again a little later, for a write whose transaction was still open. */
  retry?: (run: () => void) => void
  log?: (message: string, detail?: unknown) => void
}

/** How often, and how far apart, a write is looked at again while its transaction is still open. */
export const TOWER_COLLAB_OPEN_TRANSACTION_RETRIES = 5
export const TOWER_COLLAB_OPEN_TRANSACTION_RETRY_MS = 20

type Pending = { db: OrchestrationDb; observation: TowerCollabObservation; attempts: number }

export class TowerCollabSource {
  private readonly defer: (run: () => void) => void
  private readonly retry: (run: () => void) => void
  private readonly log: (message: string, detail?: unknown) => void
  private readonly played: string[]
  private readonly playedSet: Set<string>
  /** Every item event up to this id was examined; null until a baseline is saved. */
  private itemEventCursor: number | null
  private itemReads: Promise<void> = Promise.resolve()
  private itemReadQueued = false
  private pending: Pending[] = []
  private drainScheduled = false
  private saving: Promise<void> | null = null
  private saveAgain = false
  private failureLogged = false
  private disposed = false

  private constructor(
    private readonly deps: TowerCollabSourceDeps,
    marks: TowerCollabMarks
  ) {
    this.defer = deps.defer ?? ((run) => void setImmediate(run))
    this.retry =
      deps.retry ??
      ((run) => void setTimeout(run, TOWER_COLLAB_OPEN_TRANSACTION_RETRY_MS).unref?.())
    this.log = deps.log ?? ((message, detail) => console.error(message, detail ?? ''))
    this.played = [...marks.playedIds]
    this.playedSet = new Set(this.played)
    this.itemEventCursor = marks.itemEventCursor
  }

  /** Without a saved cursor the item events start at the newest one: nothing older is ever played. */
  static async open(deps: TowerCollabSourceDeps): Promise<TowerCollabSource> {
    const source = new TowerCollabSource(deps, await deps.marks.load())
    if (source.itemEventCursor === null) {
      await source.baseline().catch((error: unknown) => source.fail(error))
    }
    return source
  }

  /** Called on the write path: only queues. */
  observe(db: OrchestrationDb, observation: TowerCollabObservation): void {
    if (this.disposed || !this.deps.listening()) {
      return
    }
    this.pending.push({ db, observation, attempts: 0 })
    if (!this.drainScheduled) {
      this.drainScheduled = true
      this.defer(() => this.drain())
    }
  }

  /**
   * Reads what the queued writes left stored. Nothing is read, played or marked while the write's
   * transaction is still open: it is looked at again a few times, then dropped. A write that was
   * rolled back left nothing to read.
   */
  drain(): void {
    this.drainScheduled = false
    const pending = this.deps.listening() ? this.pending : []
    this.pending = []
    const waiting: Pending[] = []
    for (const entry of pending) {
      if (this.disposed) {
        return
      }
      try {
        if (entry.db.db.isTransaction) {
          if (entry.attempts < TOWER_COLLAB_OPEN_TRANSACTION_RETRIES) {
            waiting.push({ ...entry, attempts: entry.attempts + 1 })
          } else {
            this.fail(new Error('The observed write was still in an open transaction'))
          }
          continue
        }
        if (!this.playedSet.has(towerCollabObservationId(entry.observation))) {
          const draft = towerCollabDraft(entry.db, entry.observation, this.deps.bots)
          if (draft) {
            this.play(draft)
          }
        }
      } catch (error) {
        this.fail(error)
      }
    }
    if (waiting.length > 0) {
      this.pending.unshift(...waiting)
      this.drainScheduled = true
      this.retry(() => this.drain())
    }
  }

  /**
   * A bot items notice. It only says "go and read": which items it names is not looked at, and the
   * cursor moves by what was read from the events themselves. One read is queued at a time.
   */
  itemsChanged(scope: BotChangeScope): Promise<void> {
    const skipped = scope.kinds && !scope.kinds.includes('items')
    if (this.disposed || skipped || !this.deps.listening() || this.commander() === null) {
      return this.itemReads
    }
    if (!this.itemReadQueued) {
      this.itemReadQueued = true
      this.itemReads = this.itemReads
        .then(() => {
          this.itemReadQueued = false
          return this.readItemEvents()
        })
        .catch((error: unknown) => this.fail(error))
    }
    return this.itemReads
  }

  /** Everything queued so far has been read and the marks are saved. */
  async settled(): Promise<void> {
    await this.itemReads
    while (this.saving) {
      await this.saving
    }
  }

  dispose(): void {
    this.disposed = true
    this.pending = []
  }

  private fail(error: unknown): void {
    if (!this.failureLogged) {
      this.failureLogged = true
      this.log(
        '[tower] a collaboration event could not be read; later failures are not logged',
        error
      )
    }
  }

  private memberOfBot(botId: string | null): string | null {
    if (botId === null) {
      return null
    }
    const member = this.deps.tower
      .getState()
      .members.find(
        ({ presence, source }) =>
          presence === 'active' &&
          source.kind === 'bot' &&
          source.hostId === LOCAL_EXECUTION_HOST_ID &&
          source.botId === botId
      )
    return member?.memberId ?? null
  }

  /** The commander in post when it is one of this computer's bots and its term has a recorded start. */
  private commander(): { botId: string; since: number } | null {
    const state = this.deps.tower.getState()
    if (state.commanderMemberId === null || state.commanderSince === null) {
      return null
    }
    const member = state.members.find(
      ({ memberId, presence }) => memberId === state.commanderMemberId && presence === 'active'
    )
    return member?.source.kind === 'bot' && member.source.hostId === LOCAL_EXECUTION_HOST_ID
      ? { botId: member.source.botId, since: state.commanderSince }
      : null
  }

  private async baseline(): Promise<void> {
    const store = await this.deps.items()
    await this.saveCursor(store ? await store.lastEventId() : 0)
  }

  private async readItemEvents(): Promise<void> {
    if (this.disposed) {
      return
    }
    if (this.itemEventCursor === null) {
      // The baseline could not be read or saved when the source opened.
      await this.baseline()
      return
    }
    const store = await this.deps.items()
    if (!store) {
      return
    }
    await walkItemDoneEvents(store, this.itemEventCursor, async (events, examinedThrough) => {
      // Saved first: an event is never played again after a restart, even one that came mid-read.
      if (this.disposed || !(await this.saveCursor(examinedThrough))) {
        return false
      }
      for (const event of events) {
        this.playItemDone(event)
      }
      return true
    })
  }

  private playItemDone(event: BotItemDoneEvent): void {
    const commander = this.commander()
    if (commander === null || event.createdAt < commander.since) {
      return
    }
    if (event.owner === null) {
      this.fail(new Error(`No owner on record for item ${event.itemNumber} at event ${event.id}`))
      return
    }
    // Whoever holds the item now is irrelevant: it counts for the bot that held it then.
    if (event.owner.kind !== 'bot' || event.owner.botId !== commander.botId) {
      return
    }
    this.play({
      id: `item:${event.itemNumber}:done:${event.id}`,
      kind: 'team-complete',
      at: event.createdAt,
      title: event.title || null,
      evidence: 'bot-item',
      fromBotId: commander.botId,
      toBotId: null
    })
  }

  private play(draft: TowerCollabDraft): void {
    if (this.disposed || this.playedSet.has(draft.id)) {
      return
    }
    const fromMemberId = this.memberOfBot(draft.fromBotId)
    const toMemberId = this.memberOfBot(draft.toBotId)
    const missing = draft.bothEnds
      ? fromMemberId === null || toMemberId === null
      : fromMemberId === null && toMemberId === null
    // A bot writing to itself in another chat is not something between two members.
    if (missing || (fromMemberId !== null && fromMemberId === toMemberId)) {
      return
    }
    // A handoff between two members is a dispatch when the commander sends it.
    const kind =
      draft.kind === 'handoff' &&
      fromMemberId !== null &&
      toMemberId !== null &&
      fromMemberId === this.deps.tower.getState().commanderMemberId
        ? 'dispatch'
        : draft.kind
    this.deps.tower.publishCollabEvent({
      id: draft.id,
      kind,
      at: draft.at,
      fromMemberId,
      toMemberId,
      title: draft.title,
      evidence: draft.evidence
    })
    this.played.push(draft.id)
    this.playedSet.add(draft.id)
    while (this.played.length > TOWER_COLLAB_PLAYED_ID_LIMIT) {
      this.playedSet.delete(this.played.shift()!)
    }
    this.saveSoon()
  }

  /** One write at a time; a failed one is logged and the next change tries again. */
  private saveSoon(): void {
    if (this.saving) {
      this.saveAgain = true
    } else {
      void this.writeMarks(this.itemEventCursor)
    }
  }

  /** Moves the cursor only once it is on disk; false when it could not be written. */
  private async saveCursor(cursor: number): Promise<boolean> {
    while (this.saving) {
      await this.saving
    }
    return this.writeMarks(cursor)
  }

  /** The caller made sure no write is under way. */
  private writeMarks(itemEventCursor: number | null): Promise<boolean> {
    const marks = { itemEventCursor, playedIds: [...this.played] }
    const written = Promise.resolve()
      .then(() => this.deps.marks.save(marks))
      .then(
        () => {
          this.itemEventCursor = itemEventCursor
          return true
        },
        (error: unknown) => {
          this.fail(error)
          return false
        }
      )
    this.saving = written.then(() => {
      this.saving = null
      if (this.saveAgain) {
        this.saveAgain = false
        this.saveSoon()
      }
    })
    return written
  }
}
