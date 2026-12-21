import { LEGACY_AGENT_SESSION_FRAME_PROVIDER } from '../../legacy/orca-persisted-names'
import {
  AGENT_SESSION_FRAME_PROVIDER,
  currentJournalItemId,
  legacyJournalItemId
} from './agent-session-journal-names'

// Journal item ids travel under `itemId`/`…ItemId` keys (and lists under `…ItemIds`) in history pages,
// batches, submissions and params. Only those values and a providerFrame's provider are names; every
// other string, message text included, stays as sent.
const ID_KEY = /^(?:itemId|[a-z][A-Za-z]*ItemId)$/u
const ID_LIST_KEY = /^(?:itemIds|[a-z][A-Za-z]*ItemIds)$/u

type WireRename = { id: (id: string) => string; provider: (provider: string) => string }

const CURRENT: WireRename = {
  id: currentJournalItemId,
  provider: (provider) =>
    provider === LEGACY_AGENT_SESSION_FRAME_PROVIDER ? AGENT_SESSION_FRAME_PROVIDER : provider
}

const LEGACY: WireRename = {
  id: legacyJournalItemId,
  provider: (provider) =>
    provider === AGENT_SESSION_FRAME_PROVIDER ? LEGACY_AGENT_SESSION_FRAME_PROVIDER : provider
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false
  }
  const prototype: unknown = Object.getPrototypeOf(value)
  return prototype === Object.prototype || prototype === null
}

function renameIds(list: readonly unknown[], rename: WireRename): readonly unknown[] {
  const next = list.map((entry) => (typeof entry === 'string' ? rename.id(entry) : entry))
  return next.some((entry, index) => entry !== list[index]) ? next : list
}

function renameFrame(frame: unknown, rename: WireRename): unknown {
  if (!isPlainRecord(frame) || typeof frame.provider !== 'string') {
    return frame
  }
  const provider = rename.provider(frame.provider)
  return provider === frame.provider ? frame : { ...frame, provider }
}

function renameEntry(key: string, entry: unknown, rename: WireRename): unknown {
  if (typeof entry === 'string') {
    return ID_KEY.test(key) ? rename.id(entry) : entry
  }
  if (Array.isArray(entry) && ID_LIST_KEY.test(key)) {
    return renameIds(entry, rename)
  }
  if (key === 'providerFrame') {
    return renameFrame(entry, rename)
  }
  return renameWire(entry, rename)
}

/** `value` with its journal names renamed; the same value, with nothing allocated, when none occurs. */
function renameWire(value: unknown, rename: WireRename): unknown {
  if (Array.isArray(value)) {
    let items: unknown[] | null = null
    for (let index = 0; index < value.length; index += 1) {
      const next = renameWire(value[index], rename)
      if (next !== value[index]) {
        items ??= value.slice()
        items[index] = next
      }
    }
    return items ?? value
  }
  if (!isPlainRecord(value)) {
    return value
  }
  let renamed: Record<string, unknown> | null = null
  for (const key of Object.keys(value)) {
    const next = renameEntry(key, value[key], rename)
    if (next !== value[key]) {
      renamed ??= { ...value }
      renamed[key] = next
    }
  }
  return renamed ?? value
}

/** A reply or event from a 1.7.x peer with 1.8.0 journal item ids and frame provider. */
export function currentJournalWireNames<T>(value: T): T {
  return renameWire(value, CURRENT) as T
}

/** Params as a 1.7.x peer names their journal items; the same value when they name none. */
export function legacyJournalWireNames<T>(value: T): T {
  return renameWire(value, LEGACY) as T
}
