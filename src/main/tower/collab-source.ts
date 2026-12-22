// Living Pixel Tower: turns facts the orchestration database already recorded into collaboration
// events. Nothing is invented: a fact with no stored source gives no event.
import { LOCAL_EXECUTION_HOST_ID } from '../../shared/execution-host/execution-host'
import type { OrchestrationDb } from '../runtime/orchestration/db/orchestration-db'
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
  /** Whether a window asked for the events now; with none, nothing is queued or read. */
  listening: () => boolean
  /** Runs the reads after the write that was observed has returned. */
  defer?: (run: () => void) => void
  log?: (message: string, detail?: unknown) => void
}

export class TowerCollabSource {
  private readonly defer: (run: () => void) => void
  private readonly log: (message: string, detail?: unknown) => void
  private readonly played: string[]
  private readonly playedSet: Set<string>
  private pending: { db: OrchestrationDb; observation: TowerCollabObservation }[] = []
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
    this.log = deps.log ?? ((message, detail) => console.error(message, detail ?? ''))
    this.played = [...marks.playedIds]
    this.playedSet = new Set(this.played)
  }

  static async open(deps: TowerCollabSourceDeps): Promise<TowerCollabSource> {
    return new TowerCollabSource(deps, await deps.marks.load())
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

  /** The marks of everything played so far are saved. */
  async settled(): Promise<void> {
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

  private play(draft: TowerCollabDraft): void {
    if (this.disposed || this.playedSet.has(draft.id)) {
      return
    }
    const fromMemberId = this.memberOfBot(draft.fromBotId)
    const toMemberId = this.memberOfBot(draft.toBotId)
    const missing = draft.bothEnds
      ? fromMemberId === null || toMemberId === null
      : fromMemberId === null && toMemberId === null
    if (missing) {
      return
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
  }

  /** One write at a time; a failed one is logged and the next change tries again. */
  private saveSoon(): void {
    if (this.saving) {
      this.saveAgain = true
      return
    }
    const marks = { playedIds: [...this.played] }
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
}
