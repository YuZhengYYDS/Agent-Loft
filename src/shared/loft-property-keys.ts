import {
  LEGACY_PERSISTED_PROPERTY_KEYS,
  LEGACY_PLUGIN_CATALOG_PROPERTY_KEYS,
  LEGACY_PROFILE_STATE_DOMAINS,
  LEGACY_WIRE_PROPERTY_KEYS
} from './legacy/orca-persisted-names'

// 1.8.0 renamed these keys (C3); data a 1.7.x build wrote or sent still uses the old ones.

type KeyRenames = ReadonlyMap<string, string>

const invert = (byCurrent: Readonly<Record<string, string>>): KeyRenames =>
  new Map(Object.entries(byCurrent).map(([current, legacy]) => [legacy, current]))

export const CURRENT_BY_LEGACY_PERSISTED_KEY: KeyRenames = invert(LEGACY_PERSISTED_PROPERTY_KEYS)
export const CURRENT_BY_LEGACY_PROFILE_DOMAIN: KeyRenames = invert(LEGACY_PROFILE_STATE_DOMAINS)
export const CURRENT_BY_LEGACY_WIRE_KEY: KeyRenames = invert(LEGACY_WIRE_PROPERTY_KEYS)
const LEGACY_BY_CURRENT_WIRE_KEY: KeyRenames = new Map(Object.entries(LEGACY_WIRE_PROPERTY_KEYS))
const CURRENT_BY_LEGACY_CATALOG_KEY: KeyRenames = invert(LEGACY_PLUGIN_CATALOG_PROPERTY_KEYS)

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false
  }
  const prototype: unknown = Object.getPrototypeOf(value)
  return prototype === Object.prototype || prototype === null
}

function renamedRecord(entries: readonly [string, unknown][]): Record<string, unknown> {
  const renamed: Record<string, unknown> = {}
  for (const [key, entry] of entries) {
    // defineProperty: a JSON "__proto__" key stays data.
    Object.defineProperty(renamed, key, {
      value: entry,
      enumerable: true,
      writable: true,
      configurable: true
    })
  }
  return renamed
}

/**
 * `value` with every key in `renames` renamed, at any depth unless `deep` is false; the same value,
 * with nothing allocated, when none occurs. When both names are present the target name wins and the other is dropped.
 */
export function withRenamedKeys(value: unknown, renames: KeyRenames, deep = true): unknown {
  if (Array.isArray(value)) {
    if (!deep) {
      return value
    }
    let items: unknown[] | null = null
    for (let index = 0; index < value.length; index += 1) {
      const next = withRenamedKeys(value[index], renames)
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
  let entries: [string, unknown][] | null = null
  const keys = Object.keys(value)
  for (let index = 0; index < keys.length; index += 1) {
    const key = keys[index]
    const entry = value[key]
    const next = deep ? withRenamedKeys(entry, renames) : entry
    const target = renames.get(key)
    if (target === undefined && next === entry) {
      entries?.push([key, entry])
      continue
    }
    entries ??= keys.slice(0, index).map((kept) => [kept, value[kept]])
    if (target === undefined) {
      entries.push([key, next])
    } else if (!Object.hasOwn(value, target)) {
      entries.push([target, next])
    }
  }
  return entries ? renamedRecord(entries) : value
}

/** A stored record a 1.7.x build may have written, with the keys 1.8.0 reads. */
export function withCurrentPersistedKeys<T>(value: T): T {
  return withRenamedKeys(value, CURRENT_BY_LEGACY_PERSISTED_KEY) as T
}

/** withCurrentPersistedKeys on `value`'s own keys only: what it holds stays as written. */
export function withCurrentOwnPersistedKeys(value: unknown): unknown {
  return withRenamedKeys(value, CURRENT_BY_LEGACY_PERSISTED_KEY, false)
}

/** A reply a 1.7.x peer sent, with the keys 1.8.0 reads; a 1.8.0 peer's reply unchanged. */
export function withCurrentWireKeys<T>(value: T): T {
  return withRenamedKeys(value, CURRENT_BY_LEGACY_WIRE_KEY) as T
}

// Request params that carry a renamed key, by method; user data elsewhere in a request is never renamed.
const LEGACY_REQUEST_KEY_PATHS: Readonly<Record<string, readonly (readonly string[])[]>> = {
  'agentHooks.prepareCodexForWslPane': [['loftCodexHome']],
  'git.generateCommitMessage': [['sourceControlAiResolvedParams', 'usesLoftDefaultModel']],
  'git.generatePullRequestFields': [['sourceControlAiResolvedParams', 'usesLoftDefaultModel']]
}

function withLegacyKeyAtPath(value: unknown, path: readonly string[]): unknown {
  if (!isPlainRecord(value)) {
    return value
  }
  const [key, ...rest] = path
  if (rest.length === 0) {
    const legacy = LEGACY_BY_CURRENT_WIRE_KEY.get(key)
    if (legacy === undefined || !Object.hasOwn(value, key)) {
      return value
    }
    const { [key]: moved, ...others } = value
    return renamedRecord(Object.entries({ ...others, [legacy]: moved }))
  }
  const child = Object.hasOwn(value, key) ? withLegacyKeyAtPath(value[key], rest) : undefined
  return child === undefined || child === value[key] ? value : { ...value, [key]: child }
}

/** The request `params` of `method` for a 1.7.x peer, which reads only the old keys; as is when none occurs. */
export function withLegacyRequestKeys<T>(method: string | undefined, params: T): T {
  let next: unknown = params
  for (const path of (method !== undefined && LEGACY_REQUEST_KEY_PATHS[method]) || []) {
    next = withLegacyKeyAtPath(next, path)
  }
  return next as T
}

/** withCurrentWireKeys on `value`'s own keys only, for a request schema whose nested data is the user's. */
export function withCurrentOwnWireKeys(value: unknown): unknown {
  return withRenamedKeys(value, CURRENT_BY_LEGACY_WIRE_KEY, false)
}

/** Read-both: a plugin catalog, or its cached snapshot, may name `minimumLoft` by its 1.7.x key. */
export function withCurrentCatalogKeys(value: unknown): unknown {
  return withRenamedKeys(value, CURRENT_BY_LEGACY_CATALOG_KEY)
}
