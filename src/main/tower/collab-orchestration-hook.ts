// Living Pixel Tower: a read-only tap on the orchestration writes the tower plays. It only names what
// was written; every read happens later, in the listener, off the write path.
import type { OrchestrationDb } from '../runtime/orchestration/db/orchestration-db'

export type TowerCollabObservation =
  | { kind: 'dispatch'; dispatchId: string }
  /** `since`: set when the write does not say whether it settled anything; an older settle is not new. */
  | { kind: 'result'; dispatchId: string; since: number | null }
  | { kind: 'mail'; messageId: string }
  | { kind: 'bot-mail'; messageId: string }

export type TowerCollabObserver = (db: OrchestrationDb, observation: TowerCollabObservation) => void

let observer: TowerCollabObserver | null = null
let failureLogged = false

/** One listener for the process; null while the tower is not open, and then a write costs one check. */
export function setTowerCollabObserver(next: TowerCollabObserver | null): void {
  observer = next
}

function tell(db: OrchestrationDb, read: () => TowerCollabObservation | null): void {
  const current = observer
  if (!current) {
    return
  }
  try {
    const observation = read()
    if (observation) {
      current(db, observation)
    }
  } catch (error) {
    // The write it observed is already stored and must return as if nobody watched.
    if (!failureLogged) {
      failureLogged = true
      console.error('[tower] the collaboration hook failed; later failures are not logged', error)
    }
  }
}

const idOf = (value: unknown): string | null =>
  typeof value === 'object' && value !== null && 'id' in value && typeof value.id === 'string'
    ? value.id
    : null

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

const fieldOf = (value: unknown, key: string): unknown => (isRecord(value) ? value[key] : undefined)

type Read = (args: unknown[], result: unknown, startedAt: number) => TowerCollabObservation | null

const settled: Read = ([params], result) => {
  const dispatchId = fieldOf(params, 'dispatchId')
  return typeof dispatchId === 'string' &&
    fieldOf(result, 'action') === 'settled' &&
    fieldOf(result, 'duplicate') === false
    ? { kind: 'result', dispatchId, since: null }
    : null
}

const taps: Record<string, Read> = {
  createStartingWorkerDispatch: (_args, result) => {
    const dispatchId = idOf(fieldOf(result, 'dispatch'))
    return dispatchId ? { kind: 'dispatch', dispatchId } : null
  },
  settleWorkerReport: settled,
  settleWorkerReportInTransaction: settled,
  completeDispatch: ([dispatchId], _result, startedAt) =>
    typeof dispatchId === 'string' ? { kind: 'result', dispatchId, since: startedAt } : null,
  insertMessage: (_args, result) => {
    const messageId = idOf(result)
    return messageId && fieldOf(result, 'type') !== 'heartbeat' ? { kind: 'mail', messageId } : null
  },
  // The bot_requests row is written after the mail, so the request is named here, not at the insert.
  admitBotRequest: (_args, result) => {
    const messageId = fieldOf(result, 'kind') === 'sent' ? idOf(fieldOf(result, 'message')) : null
    return messageId ? { kind: 'bot-mail', messageId } : null
  },
  admitReservedBotRequest: (_args, result) => {
    const messageId = idOf(result)
    return messageId ? { kind: 'bot-mail', messageId } : null
  }
}

/** Attached last, over the crew wrappers: each call runs as before, then names what it wrote. */
export function attachTowerCollabHook(ctor: { prototype: object }): void {
  for (const [name, read] of Object.entries(taps)) {
    const original: unknown = Reflect.get(ctor.prototype, name)
    if (typeof original !== 'function') {
      continue
    }
    Object.defineProperty(ctor.prototype, name, {
      configurable: true,
      writable: true,
      value(this: OrchestrationDb, ...args: unknown[]) {
        const startedAt = observer ? Date.now() : 0
        const result: unknown = Reflect.apply(original, this, args)
        tell(this, () => read(args, result, startedAt))
        return result
      }
    })
  }
}
