import { lstatSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  LEGACY_EPHEMERAL_VM_CHECKOUT_MODE,
  LEGACY_EPHEMERAL_VM_CONNECTION_TYPE
} from '../../shared/legacy/orca-persisted-names'
import { LOFT_STORED_VALUES, PROFILE_FILE_NAMES } from '../../shared/loft-persisted-names'
import { durableWriteTempPath, writeFileDurableSync } from '../filesystem/durable-file-write'
import type { MigrationStep, MigrationStepResult } from './migration-runner'
import {
  legacyHolderDeferral,
  profileDataFolders,
  type ProfileMigrationContext
} from './profile-file-steps'

// 1.7.x stored a VM runtime's checkout mode and server connection under the old names; the 1.8.0
// schemas read only the new ones, so the runtime files are rewritten before any store opens them.

const RUNTIME_FILES = [
  PROFILE_FILE_NAMES.ephemeralVmRuntimes,
  PROFILE_FILE_NAMES.ephemeralVmRuntimesWal,
  PROFILE_FILE_NAMES.ephemeralVmRuntimeFeatures
] as const
const MAX_JSON_BYTES = 4 * 1024 * 1024

/** Field → old value → new value, applied at any depth. */
const VALUE_RENAMES: Readonly<Record<string, readonly [string, string]>> = {
  checkoutMode: [LEGACY_EPHEMERAL_VM_CHECKOUT_MODE, LOFT_STORED_VALUES.ephemeralVmCheckoutMode],
  recipeCheckoutMode: [
    LEGACY_EPHEMERAL_VM_CHECKOUT_MODE,
    LOFT_STORED_VALUES.ephemeralVmCheckoutMode
  ],
  connectionMode: [
    LEGACY_EPHEMERAL_VM_CONNECTION_TYPE,
    LOFT_STORED_VALUES.ephemeralVmConnectionType
  ],
  type: [LEGACY_EPHEMERAL_VM_CONNECTION_TYPE, LOFT_STORED_VALUES.ephemeralVmConnectionType]
}

/** The same value when nothing in it uses an old name. */
export function withCurrentVmValues(value: unknown, field?: string): unknown {
  if (Array.isArray(value)) {
    const next = value.map((entry) => withCurrentVmValues(entry))
    return next.some((entry, index) => entry !== value[index]) ? next : value
  }
  if (typeof value === 'object' && value !== null) {
    const record = value as Record<string, unknown>
    let next: Record<string, unknown> | null = null
    for (const [key, entry] of Object.entries(record)) {
      // A recipe's own data is opaque: its values are the recipe's, whatever they look like.
      const updated = key === 'userData' ? entry : withCurrentVmValues(entry, key)
      if (updated !== entry) {
        next ??= { ...record }
        next[key] = updated
      }
    }
    return next ?? value
  }
  const rename = field ? VALUE_RENAMES[field] : undefined
  return rename && value === rename[0] ? rename[1] : value
}

function rewriteRuntimeFile(path: string, log: (message: string) => void): void {
  let text: string
  try {
    const stats = lstatSync(path)
    if (!stats.isFile() || stats.size > MAX_JSON_BYTES) {
      return
    }
    text = readFileSync(path, 'utf8')
  } catch {
    return
  }
  if (
    !text.includes(LEGACY_EPHEMERAL_VM_CHECKOUT_MODE) &&
    !text.includes(LEGACY_EPHEMERAL_VM_CONNECTION_TYPE)
  ) {
    return
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    log(`left ${path}: not JSON`)
    return
  }
  const next = withCurrentVmValues(parsed)
  if (next === parsed) {
    return
  }
  const mode = lstatSync(path).mode & 0o777
  writeFileDurableSync(durableWriteTempPath(path), path, JSON.stringify(next), mode)
  log(`renamed VM runtime values in ${path}`)
}

function migrateVmValues(context: ProfileMigrationContext): MigrationStepResult {
  const deferral = legacyHolderDeferral(context)
  if (deferral) {
    return deferral
  }
  for (const dir of profileDataFolders(context.root)) {
    for (const file of RUNTIME_FILES) {
      rewriteRuntimeFile(join(dir, file), (message) => context.log(message))
    }
  }
  return { status: 'done' }
}

export const EPHEMERAL_VM_VALUES_STEP: MigrationStep<ProfileMigrationContext> = {
  id: '1.8.0/ephemeral-vm-values',
  run: migrateVmValues
}
