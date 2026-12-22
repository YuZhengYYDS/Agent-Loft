// Living Pixel Tower: turns facts the orchestration database and the bot items already recorded
// into collaboration events. Nothing is invented: a fact with no stored source gives no event.
import type { BotChangeScope } from '../../shared/bots/bot-change-scope'
import { LOCAL_EXECUTION_HOST_ID } from '../../shared/execution-host/execution-host'
import type { OrchestrationDb } from '../runtime/orchestration/db/orchestration-db'
import { readFirstDones, type TowerCollabItemReader } from './collab-item-done'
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
  /** Null while this profile has no items file. */
  items: () => Promise<TowerCollabItemReader | null>
  /** Whether a window asked for the events now; with none, nothing is queued or read. */
  listening: () => boolean
  now?: () => number
  /** Runs the reads after the write that was observed has returned. */
  defer?: (run: () => void) => void
  log?: (message: string, detail?: unknown) => void
}

export class TowerCollabSource {
  private readonly defer: (run: () => void) => void
  private readonly log: (message: string, detail?: unknown) => void
  private readonly played: string[]
  private readonly playedSet: Set<string>
  private lastItemEventId: number
  private pending: { db: OrchestrationDb; observation: TowerCollabObservation }[] = []
  private drainScheduled = false
  private itemReads: Promise<void> = Promise.resolve()
  private saving: Promise<void> | null = null
  private saveAgain = false
  private failureLogged = false
  private disposed = false

  private constructor(
    private readonly deps: TowerCollabSourceDeps,
    marks: TowerCollabMarks,
    /** Facts recorded before this are not played: the tower was not open for them. */
    private readonly openedAt: number
  ) {
    this.defer = deps.defer ?? ((run) => void setImmediate(run))
    this.log = deps.log ?? ((message, detail) => console.error(message, detail ?? ''))
    this.played = [...marks.playedIds]
    this.playedSet = new Set(this.played)
    this.lastItemEventId = marks.lastItemEventId
  }

  static async open(deps: TowerCollabSourceDeps): Promise<TowerCollabSource> {
    const marks = await deps.marks.load()
    return new TowerCollabSource(deps, marks, (deps.now ?? Date.now)())
  }

  /** Called on the write path: only queues. */
  observe(db: OrchestrationDb, observation: TowerCollabObservation): void {
    if (this.disposed || !this.deps.listening()) {
      return
    }
    this.pending.push({ db, observation })
    if (!this.drainScheduled) {
      this.drainScheduled = true
      this.defer(() => this.drain())
    }
  }

  /** Reads what the queued writes left stored; a write that was rolled back left nothing. */
  drain(): void {
    this.drainScheduled = false
    const pending = this.deps.listening() ? this.pending : []
    this.pending = []
    for (const { db, observation } of pending) {
      if (this.disposed) {
        return
      }
      try {
        if (!this.playedSet.has(towerCollabObservationId(observation))) {
          const draft = towerCollabDraft(db, observation, this.deps.bots)
          if (draft) {
            this.play(draft)
          }
        }
      } catch (error) {
        this.fail(error)
      }
    }
  }

  /** A bot items notice: the commander's items it covers are checked for a first done. */
  itemsChanged(scope: BotChangeScope): Promise<void> {
    const skipped = scope.kinds && !scope.kinds.includes('items')
    if (this.disposed || skipped || !this.deps.listening()) {
      return this.itemReads
    }
    this.itemReads = this.itemReads
      .then(() => this.readItems(scope))
      .catch((error: unknown) => this.fail(error))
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

  private commanderBotId(): string | null {
    const state = this.deps.tower.getState()
    const commander = state.members.find(
      ({ memberId, presence }) => memberId === state.commanderMemberId && presence === 'active'
    )
    return commander?.source.kind === 'bot' && commander.source.hostId === LOCAL_EXECUTION_HOST_ID
      ? commander.source.botId
      : null
  }

  private play(draft: TowerCollabDraft): boolean {
    if (this.disposed || this.playedSet.has(draft.id)) {
      return false
    }
    const fromMemberId = this.memberOfBot(draft.fromBotId)
    const toMemberId = this.memberOfBot(draft.toBotId)
    const missing = draft.bothEnds
      ? fromMemberId === null || toMemberId === null
      : fromMemberId === null && toMemberId === null
    if (missing) {
      return false
    }
    this.deps.tower.publishCollabEvent({
      id: draft.id,
      kind: draft.kind,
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
    return true
  }

  /** One write at a time; a failed one is logged and the next change tries again. */
  private saveSoon(): void {
    if (this.saving) {
      this.saveAgain = true
      return
    }
    const marks = { lastItemEventId: this.lastItemEventId, playedIds: [...this.played] }
    this.saving = Promise.resolve()
      .then(() => this.deps.marks.save(marks))
      .catch((error: unknown) => this.fail(error))
      .then(() => {
        this.saving = null
        if (this.saveAgain) {
          this.saveAgain = false
          this.saveSoon()
        }
      })
  }

  private async readItems(scope: BotChangeScope): Promise<void> {
    const commander = this.commanderBotId()
    if (commander === null || (scope.botIds && !scope.botIds.includes(commander))) {
      return
    }
    const store = await this.deps.items()
    if (!store) {
      return
    }
    for (const { item, event } of await readFirstDones(
      store,
      scope,
      commander,
      this.lastItemEventId
    )) {
      if (event.id <= this.lastItemEventId || event.createdAt < this.openedAt) {
        continue
      }
      // Still the commander's: the owner may have picked another while the events were read.
      if (this.commanderBotId() !== commander) {
        return
      }
      const played = this.play({
        id: `item:${item.uid}:done`,
        kind: 'team-complete',
        at: event.createdAt,
        title: item.title || null,
        evidence: 'bot-item',
        fromBotId: commander,
        toBotId: null
      })
      if (played) {
        this.lastItemEventId = event.id
        this.saveSoon()
      }
    }
  }
}
