// Living Pixel Tower: when the bot items' done events are read. A done event is handed on only if a
// window was listening when it was recorded. That holds by structure: listening time is cut into
// numbered cycles where windows register, every read round belongs to the cycle it was asked in,
// each cycle first moves the cursor to the newest event, and a round or baseline found in another
// cycle, or with nobody listening, is void: it saves no cursor and sends nothing.
import type { BotItemDoneEvent } from '../bots/bot-item-done-events'
import { walkItemDoneEvents, type TowerCollabItemReader } from './collab-item-done'

export type TowerItemDoneReadsDeps = {
  /** This computer's bot items; null while this profile has no items file. */
  items: () => Promise<TowerCollabItemReader | null>
  /**
   * The number of the listening cycle now: it goes up, at once, each time a window begins to listen
   * after none did. Null while nobody listens, and for good once the source is disposed.
   */
  cycle: () => number | null
  /** Every item event up to this id was examined; null until a baseline is saved. */
  cursor: () => number | null
  /**
   * Resolves false when the cursor was not put on disk; it then has not moved. `wanted` is asked
   * again right before the write starts, after any wait for a write under way: false means no write.
   */
  saveCursor: (cursor: number, wanted: () => boolean) => Promise<boolean>
  play: (event: BotItemDoneEvent) => void
  fail: (error: unknown) => void
}

export class TowerItemDoneReads {
  /** The cycle `baselined` is for. */
  private baselineCycle: number | null = null
  /** That cycle's move of the cursor to the newest event: true once it is saved. */
  private baselined: Promise<boolean> = Promise.resolve(false)
  /** The cycle a round is waiting to run for: one waiting round for each cycle. */
  private queuedCycle: number | null = null
  private rounds: Promise<void> = Promise.resolve()

  constructor(private readonly deps: TowerItemDoneReadsDeps) {}

  /** On opening: nothing recorded before now is ever played, whatever cursor was left on disk. */
  start(): Promise<void> {
    if (this.look() === null && this.deps.cursor() === null) {
      // No cycle yet; this only leaves a cursor on disk.
      this.baselined = this.baseline(null)
    }
    return this.settled()
  }

  /** A notice that items changed: a round is queued for the cycle the notice came in. */
  noticed(): Promise<void> {
    const cycle = this.look()
    // A round still waiting for an earlier cycle never stands for this notice: it is void.
    if (cycle !== null && this.queuedCycle !== cycle) {
      this.queuedCycle = cycle
      this.rounds = this.rounds
        .then(() => {
          if (this.queuedCycle === cycle) {
            this.queuedCycle = null
          }
          return this.round(cycle)
        })
        .catch((error: unknown) => this.deps.fail(error))
    }
    return this.settled()
  }

  /** The first window started listening, or the last one stopped: a prompt to look at the cycle. */
  listeningChanged(): Promise<void> {
    this.look()
    return this.settled()
  }

  /** Every round and baseline asked for so far has ended. */
  async settled(): Promise<void> {
    let rounds: Promise<void>
    let baselined: Promise<boolean>
    do {
      rounds = this.rounds
      baselined = this.baselined
      await Promise.all([rounds, baselined])
    } while (rounds !== this.rounds || baselined !== this.baselined)
  }

  /** The cycle now; one seen for the first time starts with its baseline, before any of its reads. */
  private look(): number | null {
    const cycle = this.deps.cycle()
    if (cycle !== null && cycle !== this.baselineCycle) {
      this.baselineCycle = cycle
      this.baselined = this.baseline(cycle)
    }
    return cycle
  }

  /** Never rejects. False when it was not saved; void when its cycle is over. */
  private async baseline(cycle: number | null): Promise<boolean> {
    try {
      const current = (): boolean => cycle === null || this.deps.cycle() === cycle
      const store = await this.deps.items()
      // Asked before the read too: a cycle that ended while the store was awaited reads nothing.
      if (!current()) {
        return false
      }
      const newest = store ? await store.lastEventId() : 0
      return current() && (await this.deps.saveCursor(newest, current))
    } catch (error) {
      this.deps.fail(error)
      return false
    }
  }

  /** One round of the cycle its notice came in. */
  private async round(cycle: number): Promise<void> {
    const valid = (): boolean => this.deps.cycle() === cycle
    if (!valid()) {
      return
    }
    // Valid, so `baselined` is this cycle's: the notice looked before queueing.
    if (!(await this.baselined)) {
      if (valid()) {
        // It could not be read or saved: taken again, and what was recorded until now is not played.
        this.baselined = this.baseline(cycle)
      }
      return
    }
    const store = await this.deps.items()
    // Read only now: nothing from before a wait is used after it.
    const cursor = this.deps.cursor()
    if (!store || cursor === null || !valid()) {
      return
    }
    const examined = async (events: BotItemDoneEvent[], through: number): Promise<boolean> => {
      // Saved before it is played: an event is never played again after a restart.
      if (!valid() || !(await this.deps.saveCursor(through, valid)) || !valid()) {
        return false
      }
      events.forEach((event) => this.deps.play(event))
      return true
    }
    await walkItemDoneEvents(store, cursor, examined, valid)
  }
}
