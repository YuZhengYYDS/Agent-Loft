// Living Pixel Tower: a read-only tap on the orchestration writes the tower plays. It only names what
// was written; every read happens later, in the listener, off the write path.
import { hasSessionAddressPrefix } from '../../shared/agent-session/identity/loft-session-address-prefix'
import { parseBotAddress } from '../../shared/bot-roster'
import type { OrchestrationDb } from '../runtime/orchestration/db/orchestration-db'

export type TowerCollabObservation =
  | { kind: 'dispatch'; dispatchId: string }
  /** `since`: set when the write does not say whether it settled anything; an older settle is not new. */
  | { kind: 'result'; dispatchId: string; since: number | null }
  | { kind: 'mail'; messageId: string }
  | { kind: 'bot-mail'; messageId: string }

export type TowerCollabObserver = {
  /** False while no window listens: the write is then not even looked at. */
  wanted(): boolean
  observe(db: OrchestrationDb, observation: TowerCollabObservation): void
}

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
    const observation = current.wanted() ? read() : null
    if (observation) {
      current.observe(db, observation)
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

const MAIL_TYPES: ReadonlySet<unknown> = new Set([
  'question',
  'escalation',
  'decision_gate',
  'handoff'
])

/** Whether an address can be a bot's: its own chat session or `bot:<name>`. Text only, no lookup. */
const canNameBot = (handle: unknown): boolean =>
  typeof handle === 'string' &&
  (hasSessionAddressPrefix(handle) || parseBotAddress(handle) !== null)

/** Mail that can become an event, told from the stored row alone: a plain status never is. */
function isCollabMail(row: unknown): boolean {
  const from = fieldOf(row, 'from_handle')
  const to = fieldOf(row, 'to_handle')
  // Only a reply that carries an answer can be a result: a notice of no answer carries none.
  if (
    typeof fieldOf(row, 'reply_to') === 'string' &&
    typeof fieldOf(row, 'payload') === 'string' &&
    canNameBot(from)
  ) {
    return true
  }
  return (
    MAIL_TYPES.has(fieldOf(row, 'type')) &&
    (canNameBot(from) || canNameBot(to) || (typeof to === 'string' && to.startsWith('run:')))
  )
}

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
    return messageId && isCollabMail(result) ? { kind: 'mail', messageId } : null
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
