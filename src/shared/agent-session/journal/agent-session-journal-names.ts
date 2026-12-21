import {
  LEGACY_AGENT_SESSION_FRAME_PROVIDER,
  LEGACY_JOURNAL_ITEM_PROVIDER
} from '../../legacy/orca-persisted-names'

/** The provider of a journal item Agent Loft minted before any provider echo (`loft:<id>`). */
export const JOURNAL_ITEM_PROVIDER = 'loft'
/** The provider of the frames Agent Loft itself adds to journal items. */
export const AGENT_SESSION_FRAME_PROVIDER = 'loft'

const ITEM_PREFIX = `${JOURNAL_ITEM_PROVIDER}:`
const LEGACY_ITEM_PREFIX = `${LEGACY_JOURNAL_ITEM_PROVIDER}:`

/** True for Agent Loft's own frames, including those a 1.7.x host or journal wrote. */
export function isAgentSessionFrameProvider(provider: string | undefined): boolean {
  return (
    provider === AGENT_SESSION_FRAME_PROVIDER || provider === LEGACY_AGENT_SESSION_FRAME_PROVIDER
  )
}

/** The text a client without the frame shows; Agent Loft's frames keep the spelling 1.7.x saved. */
export function isProviderFrameFallbackText(
  text: string,
  frame: { provider: string; kind: string }
): boolean {
  return (
    text === `${frame.provider} · ${frame.kind}` ||
    (isAgentSessionFrameProvider(frame.provider) &&
      text === `${LEGACY_AGENT_SESSION_FRAME_PROVIDER} · ${frame.kind}`)
  )
}

/** The 1.8.0 key of an item id a 1.7.x journal wrote; any other id unchanged. */
export function currentJournalItemId(id: string): string {
  return id.startsWith(LEGACY_ITEM_PREFIX) ? ITEM_PREFIX + id.slice(LEGACY_ITEM_PREFIX.length) : id
}

/** The key a 1.7.x peer knows an item id by; any other id unchanged. */
export function legacyJournalItemId(id: string): string {
  return id.startsWith(ITEM_PREFIX) ? LEGACY_ITEM_PREFIX + id.slice(ITEM_PREFIX.length) : id
}

type Rename = { id: (id: string) => string; frame: (provider: string) => string }

const CURRENT: Rename = {
  id: currentJournalItemId,
  frame: (provider) =>
    provider === LEGACY_AGENT_SESSION_FRAME_PROVIDER ? AGENT_SESSION_FRAME_PROVIDER : provider
}

const LEGACY: Rename = {
  id: legacyJournalItemId,
  frame: (provider) =>
    provider === AGENT_SESSION_FRAME_PROVIDER ? LEGACY_AGENT_SESSION_FRAME_PROVIDER : provider
}

/**
 * Where a journal item holds item ids and Agent Loft's frame provider. Only these values are names;
 * text, tool input and every other string stay as written, even when they contain an old name.
 */
export const JOURNAL_ITEM_ID_PATHS = ['itemId', 'turnScope.turnItemId', 'body.userItemId'] as const
export const JOURNAL_ITEM_FRAME_PATHS = [
  'body.providerFrame.provider',
  'body.blocks[].providerFrame.provider'
] as const

function renameAt(
  value: unknown,
  path: readonly string[],
  rename: (name: string) => string
): unknown {
  if (path.length === 0) {
    return typeof value === 'string' ? rename(value) : value
  }
  const [head, ...rest] = path
  if (head.endsWith('[]')) {
    const list = (value as Record<string, unknown> | null)?.[head.slice(0, -2)]
    if (!Array.isArray(list)) {
      return value
    }
    const next = list.map((entry) => renameAt(entry, rest, rename))
    return next.some((entry, index) => entry !== list[index])
      ? { ...(value as object), [head.slice(0, -2)]: next }
      : value
  }
  if (!value || typeof value !== 'object' || !Object.hasOwn(value, head)) {
    return value
  }
  const record = value as Record<string, unknown>
  const next = renameAt(record[head], rest, rename)
  return next === record[head] ? value : { ...record, [head]: next }
}

function renameItem<T>(item: T, rename: Rename): T {
  let next: unknown = item
  for (const path of JOURNAL_ITEM_ID_PATHS) {
    next = renameAt(next, path.split('.'), rename.id)
  }
  for (const path of JOURNAL_ITEM_FRAME_PATHS) {
    next = renameAt(next, path.split('.'), rename.frame)
  }
  return next as T
}

/** A journal item a 1.7.x host or journal wrote, with 1.8.0 ids and frame provider; unchanged when none. */
export function currentJournalItemNames<T>(item: T): T {
  return renameItem(item, CURRENT)
}

/** A journal item as a 1.7.x peer names it. */
export function legacyJournalItemNames<T>(item: T): T {
  return renameItem(item, LEGACY)
}
