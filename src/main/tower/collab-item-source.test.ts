import { expect, it } from 'vitest'
import type { BotItemDoneEvent } from '../bots/bot-item-done-events'
import type { TowerCollabItemReader } from './collab-item-done'
import { TowerItemDoneReads } from './collab-item-source'

// Every order of these, with the store and the marks write answering only when the order says so.
const ACTIONS = ['notice', 'unsubscribe', 'subscribe', 'record', 'save', 'items'] as const
type Action = (typeof ACTIONS)[number]

type Opening = {
  /** A window already listens when the source opens. */
  listening: boolean
  /** The cursor left on disk by the run before. */
  cursor: number | null
  /** Whether the source is told of listener changes; it is not while it opens. */
  told: boolean
}

type Outcome = { played: number[]; watched: boolean[] }

async function flush(): Promise<void> {
  for (let hop = 0; hop < 40; hop++) {
    await Promise.resolve()
  }
}

/** Two events exist before the source opens; `actions` run after `start()`, which is not awaited. */
async function run(opening: Opening, actions: readonly Action[]): Promise<Outcome> {
  // Recorded while the app was closed: nobody listened.
  const watched = [false, false]
  const played: number[] = []
  const saves: (() => void)[] = []
  const stores: (() => void)[] = []
  let listening = opening.listening
  let cycle = listening ? 1 : 0
  let cursor = opening.cursor
  const event = (id: number): BotItemDoneEvent => ({
    id,
    createdAt: id,
    itemUid: `uid-${id}`,
    itemNumber: id,
    title: '',
    owner: null
  })
  const reader: TowerCollabItemReader = {
    lastEventId: async () => watched.length,
    doneEvents: async (afterId, throughId, limit) =>
      watched
        .map((_unused, index) => index + 1)
        .filter((id) => id > afterId && id <= throughId)
        .slice(0, limit)
        .map(event)
  }
  const reads = new TowerItemDoneReads({
    items: () => new Promise((resolve) => stores.push(() => resolve(reader))),
    cycle: () => (listening ? cycle : null),
    cursor: () => cursor,
    saveCursor: (next) =>
      new Promise((resolve) =>
        saves.push(() => {
          cursor = cursor === null || next > cursor ? next : cursor
          resolve(true)
        })
      ),
    play: ({ id }) => void played.push(id),
    fail: (error) => {
      throw error
    }
  })
  const act: Record<Action, () => void> = {
    notice: () => void reads.noticed(),
    unsubscribe: () => {
      listening = false
      if (opening.told) {
        void reads.listeningChanged()
      }
    },
    subscribe: () => {
      cycle += listening ? 0 : 1
      listening = true
      if (opening.told) {
        void reads.listeningChanged()
      }
    },
    record: () => void watched.push(listening),
    save: () => saves.shift()?.(),
    items: () => stores.shift()?.()
  }
  void reads.start()
  await flush()
  for (const action of actions) {
    act[action]()
    await flush()
  }
  // Everything held is let go, so nothing that would still be sent stays unseen.
  while (saves.length + stores.length > 0) {
    saves.splice(0).forEach((release) => release())
    stores.splice(0).forEach((release) => release())
    await flush()
  }
  await reads.settled()
  return { played, watched }
}

function orders(length: number): Action[][] {
  let all: Action[][] = [[]]
  for (let position = 0; position < length; position++) {
    all = all.flatMap((order) => ACTIONS.map((action) => [...order, action]))
  }
  return all
}

const OPENINGS: Opening[] = [true, false].flatMap((listening) =>
  [null, 1].flatMap((cursor) => [true, false].map((told) => ({ listening, cursor, told })))
)

it('never sends a done event recorded while nobody listened, and never one twice, in any order of 5 actions from any opening', async () => {
  const broken: string[] = []
  let runs = 0
  let sent = 0
  for (const opening of OPENINGS) {
    for (const order of orders(5)) {
      const { played, watched } = await run(opening, order)
      runs++
      sent += played.length
      const unwatched = played.some((id) => !watched[id - 1])
      const twice = new Set(played).size !== played.length
      if (unwatched || twice) {
        broken.push(`${JSON.stringify(opening)} ${order.join(',')} sent ${played.join(',')}`)
      }
    }
  }
  expect(broken.slice(0, 5)).toEqual([])
  // 8 openings, 6 actions at 5 positions.
  expect(runs).toBe(62208)
  // Not true by sending nothing.
  expect(sent).toBeGreaterThan(1000)
})

it('sends what is recorded while a window listens, from each opening', async () => {
  const told = { listening: true, cursor: 1, told: true }
  // Events 1 and 2 are from before the opening; 3 is recorded with the window listening.
  expect((await run(told, ['items', 'save', 'record', 'notice'])).played).toEqual([3])
  expect((await run(told, ['items', 'save', 'record', 'record', 'notice'])).played).toEqual([3, 4])
  // No window at the opening: 3 is unwatched, the window arrives, 4 is sent.
  const closed = { listening: false, cursor: 1, told: false }
  expect(
    (await run(closed, ['record', 'subscribe', 'notice', 'items', 'save', 'record', 'notice']))
      .played
  ).toEqual([4])
})
