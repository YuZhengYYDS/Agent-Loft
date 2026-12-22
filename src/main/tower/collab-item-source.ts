// Living Pixel Tower: when the bot items' done events are read. A done event is handed on only if a
// window was listening when it was recorded: whatever is recorded with nobody listening is jumped
// over by moving the cursor to the newest event as soon as a window listens again.
import type { BotItemDoneEvent } from '../bots/bot-item-done-events'
import { walkItemDoneEvents, type TowerCollabItemReader } from './collab-item-done'

export type TowerItemDoneReadsDeps = {
  /** This computer's bot items; null while this profile has no items file. */
  items: () => Promise<TowerCollabItemReader | null>
  /** Whether a window listens now; false for good once the source is disposed. */
  listening: () => boolean
  /** Every item event up to this id was examined; null until a baseline is saved. */
  cursor: () => number | null
  /** Resolves false when the cursor could not be put on disk; it then has not moved. */
  saveCursor: (cursor: number) => Promise<boolean>
  play: (event: BotItemDoneEvent) => void
  fail: (error: unknown) => void
}

export class TowerItemDoneReads {
  /** What follows the cursor was recorded, or may have been, with no window listening. */
  private unwatched = true
  /** Counts the times a window began listening after none did; a read round belongs to one. */
  private cycle = 0
  private reads: Promise<void> = Promise.resolve()
  private readQueued = false

  constructor(private readonly deps: TowerItemDoneReadsDeps) {}

  /** On opening: nothing recorded before now is ever played, whatever cursor was left on disk. */
  start(): Promise<void> {
    if (this.deps.cursor() === null || this.deps.listening()) {
      this.reads = this.baseline().catch((error: unknown) => this.deps.fail(error))
    }
    return this.reads
  }

  /** A notice that items changed: one read is queued at a time. */
  noticed(): Promise<void> {
    if (this.watched() && !this.readQueued) {
      this.readQueued = true
      this.reads = this.reads
        .then(() => {
          this.readQueued = false
          return this.read()
        })
        .catch((error: unknown) => this.deps.fail(error))
    }
    return this.reads
  }

  /** The first window started listening, or the last one stopped. */
  listeningChanged(listening: boolean): Promise<void> {
    if (!listening) {
      this.unwatched = true
    } else if (this.unwatched) {
      // A new cycle. The cursor goes to the newest event as of now, not after a round still under
      // way: that round belongs to the cycle before and stops. Every later read waits for this.
      this.cycle++
      const baseline = this.baseline().catch((error: unknown) => this.deps.fail(error))
      this.reads = Promise.all([this.reads, baseline]).then(() => undefined)
    }
    return this.reads
  }

  settled(): Promise<void> {
    return this.reads
  }

  private watched(): boolean {
    if (!this.deps.listening()) {
      this.unwatched = true
      return false
    }
    return true
  }

  private async baseline(): Promise<void> {
    // Taken with nobody listening it covers nothing after it; cleared first, so a window lost
    // while this reads sets it again.
    this.unwatched = !this.deps.listening()
    try {
      const store = await this.deps.items()
      if (!(await this.deps.saveCursor(store ? await store.lastEventId() : 0))) {
        this.unwatched = true
      }
    } catch (error) {
      this.unwatched = true
      throw error
    }
  }

  private async read(): Promise<void> {
    if (!this.watched()) {
      return
    }
    const cursor = this.deps.cursor()
    if (cursor === null || this.unwatched) {
      // No baseline was saved yet for the time since a window last listened.
      await this.baseline()
      return
    }
    const store = await this.deps.items()
    if (!store) {
      return
    }
    // Listening now is not enough: the window may have left and come back while a batch was read.
    const cycle = this.cycle
    const wanted = (): boolean => this.watched() && !this.unwatched && this.cycle === cycle
    const examined = async (events: BotItemDoneEvent[], through: number): Promise<boolean> => {
      // A batch read while the last window left is dropped: not played, and the cursor stays.
      // Saved before it is played: an event is never played again after a restart.
      if (!wanted() || !(await this.deps.saveCursor(through)) || !wanted()) {
        return false
      }
      events.forEach((event) => this.deps.play(event))
      return true
    }
    await walkItemDoneEvents(store, cursor, examined, wanted)
  }
}
