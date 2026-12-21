import {
  LEGACY_PARTITION_NAME_PREFIX,
  LEGACY_PARTITION_PATTERN
} from '../legacy/orca-persisted-names'

// Electron session partitions since 1.8.0. Each 1.7.x `persist:orca-<rest>` partition became
// `persist:loft-<rest>`: the startup migration moves `Partitions/orca-<rest>` to `Partitions/loft-<rest>`.
const PERSIST = 'persist:'
export const LOFT_PARTITION_NAME_PREFIX = 'persist:loft-'
export const BROWSER_PARTITION = `${LOFT_PARTITION_NAME_PREFIX}browser`
export const BROWSER_ROUTE_PARTITION_PREFIX = `${LOFT_PARTITION_NAME_PREFIX}browser-v`
export const BROWSER_SSH_PARTITION_PREFIX = `${LOFT_PARTITION_NAME_PREFIX}browser-v1-`
export const BROWSER_UNMINTED_PARTITION_PREFIX = `${LOFT_PARTITION_NAME_PREFIX}browser-unminted-`
export const BROWSER_SESSION_PARTITION_PREFIX = `${LOFT_PARTITION_NAME_PREFIX}browser-session-`
export const PROFILE_PARTITION_PREFIX = `${LOFT_PARTITION_NAME_PREFIX}profile-`
export const PLUGIN_PARTITION_PREFIX = `${LOFT_PARTITION_NAME_PREFIX}plugin-`
export const PARTITION_PATTERN = /^persist:loft-[A-Za-z0-9_-]+$/
export const ROUTE_PARTITION_PATTERN = /^persist:loft-browser-v1-[a-f0-9]{64}$/

/** The 1.8.0 name of a partition a 1.7.x build or host named; any other value as it is. */
export function currentPartitionName(partition: string): string {
  return LEGACY_PARTITION_PATTERN.test(partition)
    ? `${LOFT_PARTITION_NAME_PREFIX}${partition.slice(LEGACY_PARTITION_NAME_PREFIX.length)}`
    : partition
}

/** `Partitions/<name>`: Electron's folder for a persistent partition. */
export function partitionFolderName(partition: string): string {
  return partition.startsWith(PERSIST) ? partition.slice(PERSIST.length) : partition
}

/** Whether any string value or object key in `value` is exactly a 1.7.x partition name. */
export function hasLegacyPartitionName(value: unknown): boolean {
  if (typeof value === 'string') {
    return LEGACY_PARTITION_PATTERN.test(value)
  }
  if (Array.isArray(value)) {
    return value.some(hasLegacyPartitionName)
  }
  if (value && typeof value === 'object') {
    for (const [key, entry] of Object.entries(value)) {
      if (LEGACY_PARTITION_PATTERN.test(key) || hasLegacyPartitionName(entry)) {
        return true
      }
    }
  }
  return false
}

/** A copy of `value` with every string value and object key that is exactly a 1.7.x partition
 *  name renamed; `value` itself when none is. A key both builds wrote keeps the 1.8.0 entry. */
export function renamePartitionsInJson(value: unknown): unknown {
  if (!hasLegacyPartitionName(value)) {
    return value
  }
  if (typeof value === 'string') {
    return currentPartitionName(value)
  }
  if (Array.isArray(value)) {
    return value.map(renamePartitionsInJson)
  }
  if (!value || typeof value !== 'object') {
    return value
  }
  const next: Record<string, unknown> = {}
  for (const [key, entry] of Object.entries(value)) {
    const nextKey = currentPartitionName(key)
    if (nextKey !== key && Object.hasOwn(value, nextKey)) {
      continue
    }
    next[nextKey] = renamePartitionsInJson(entry)
  }
  return next
}
