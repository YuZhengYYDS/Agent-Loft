import { randomBytes } from 'node:crypto'
import { join } from 'node:path'
import process from 'node:process'
import { withFileTransactionLock } from '../../filesystem/file-transaction-lock'
import { profileStateAccessMachineIdentity } from '../../persistence/profile-state/access/profile-state-access-identity'
import {
  resolveLoftdLegacyKeyringReader,
  type LoftdLegacyKeyringReader
} from './loftd-legacy-keyring-key'
import {
  decodeMasterKey,
  isTemporaryKeyDir,
  legacyLoftdSecretStateFileName,
  loftdSecretStateFileName,
  publishRecordExclusively,
  readStoredRecord,
  replaceRecord,
  restrictExistingRecord,
  type StoredKeyState
} from './loftd-secret-key-record'
import {
  describeLoftdHostKeyGap,
  describeLoftdDisposableProfile,
  describeLoftdPlaintextOptOut,
  describeLoftdSealingUnavailable,
  ORCAD_PLAINTEXT_SECRETS_ENV
} from './loftd-secret-protection-gap'
import {
  deriveLoftdSealingKeys,
  matchesLoftdSealingKeyCheck,
  LOFTD_MASTER_KEY_BYTES,
  loftdSealingKeyCheck,
  type LoftdSealingKeys
} from './loftd-secret-sealing'

export type StoreState =
  | { kind: 'pending' }
  | { kind: 'plaintext'; reason: string }
  | { kind: 'ready'; keys: LoftdSealingKeys; gap: string | null }
  | { kind: 'unavailable'; message: string }

export type LoftdSecretStorePrepareOptions = {
  /** Keep the key beside the credentials so their lifetimes match. */
  keyDir: string
  /** Disposable profiles leave persistent keys untouched. */
  userDataPath?: string
  platform?: NodeJS.Platform
  env?: NodeJS.ProcessEnv
  legacyKeyring?: LoftdLegacyKeyringReader | null
  machineIdentity?: () => string | null
  isTemporaryKeyDir?: (keyDir: string) => boolean
}

type Context = {
  machineId: string | null
  statePath: string
  legacyKeyring: () => LoftdLegacyKeyringReader | null
  log: (message: string) => void
  unavailable: (reason: string) => StoreState
}

export function loftdSecretStatePath(options: LoftdSecretStorePrepareOptions): string {
  const machineId = (options.machineIdentity ?? profileStateAccessMachineIdentity)()
  return join(options.keyDir, loftdSecretStateFileName(machineId))
}

function newFileRecord(machineId: string | null): StoredKeyState {
  const master = randomBytes(LOFTD_MASTER_KEY_BYTES)
  return {
    version: 1,
    backend: 'host-file',
    key: master.toString('base64'),
    hostBound: machineId !== null,
    check: loftdSealingKeyCheck(deriveLoftdSealingKeys(master, machineId ?? ''))
  }
}

/** Migrate legacy keyring keys once; inaccessible keys are replaced and old credentials need reconnecting. */
async function migrateKeyringRecord(
  stored: Extract<StoredKeyState, { backend: 'os-keyring' }>,
  context: Context
): Promise<StoreState | 'reload'> {
  const reader = context.legacyKeyring()
  const found = reader ? await reader(stored.account) : { failure: 'no OS keyring is reachable' }
  const master = 'key' in found ? decodeMasterKey(found.key) : null
  const matches =
    master !== null && matchesLoftdSealingKeyCheck(deriveLoftdSealingKeys(master, ''), stored.check)
  const record: StoredKeyState =
    master && matches
      ? {
          version: 1,
          backend: 'host-file',
          key: master.toString('base64'),
          hostBound: false,
          check: stored.check
        }
      : newFileRecord(context.machineId)
  const replaced = replaceRecord(context.statePath, record, stored)
  if (replaced === 'changed') {
    return 'reload'
  }
  if (replaced !== 'replaced') {
    return context.unavailable(replaced)
  }
  const why = 'failure' in found ? found.failure : 'it is not the key the credentials use'
  context.log(
    matches
      ? '[secrets] Copied the credential key from the OS keyring into the owner-only key file.'
      : `[secrets] Could not read the credential key from the OS keyring (${why}); started a new ` +
          'key file. Reconnect any integration whose saved credential no longer opens.'
  )
  return 'reload'
}

async function loadStoredRecord(
  stored: StoredKeyState,
  context: Context
): Promise<StoreState | 'reload'> {
  if (stored.backend === 'os-keyring') {
    // Serialize concurrent key migrations.
    // Retry beyond the bounded keyring read budget.
    return withFileTransactionLock(
      context.statePath,
      async () => {
        // Another start may have migrated the record while this one waited.
        const current = readStoredRecord(context.statePath)
        return current.kind === 'record' &&
          current.stored.backend === 'os-keyring' &&
          current.stored.check === stored.check
          ? migrateKeyringRecord(current.stored, context)
          : 'reload'
      },
      { retries: 4 }
    ).catch((error: unknown) =>
      context.unavailable(
        `its key record could not be locked against another server (${String(error)})`
      )
    )
  }
  const { unavailable } = context
  if (!(await restrictExistingRecord(context.statePath))) {
    return unavailable(`its key record ${context.statePath} could not be restricted to this user`)
  }
  const master = decodeMasterKey(stored.key)
  const binding = stored.hostBound ? context.machineId : ''
  if (!master || binding === null) {
    return unavailable('this machine no longer reports the machine ID its key is bound to')
  }
  const keys = deriveLoftdSealingKeys(master, binding)
  if (!matchesLoftdSealingKeyCheck(keys, stored.check)) {
    return unavailable('its key is bound to a different machine ID')
  }
  return { kind: 'ready', keys, gap: describeLoftdHostKeyGap(stored.hostBound) }
}

/**
 * Records this server should adopt rather than mint a new key over, newest name first: the 1.7.x
 * name of this machine's record, then records kept while the host reported no machine ID (Windows
 * loftd before it could read the registry). Unnamed records are not host-bound, so they still
 * derive here. Sources stay for any older server sharing this home.
 */
function earlierRecordPaths(keyDir: string, machineId: string | null): string[] {
  const names = [legacyLoftdSecretStateFileName(machineId)]
  if (machineId !== null) {
    names.push(loftdSecretStateFileName(null), legacyLoftdSecretStateFileName(null))
  }
  return names.map((name) => join(keyDir, name))
}

/** Copy the first earlier record to this server's name; minting a new key would lose every credential it sealed. */
function adoptEarlierRecord(
  keyDir: string,
  machineId: string | null,
  context: Context
): 'adopt' | StoreState | null {
  for (const path of earlierRecordPaths(keyDir, machineId)) {
    const earlier = readStoredRecord(path)
    if (earlier.kind === 'absent') {
      continue
    }
    if (earlier.kind === 'unreadable') {
      // It may hold the only copy of the key: never mint a new one beside it. Name it, not the
      // record this server would use, which doesn't exist yet.
      return { kind: 'unavailable', message: describeLoftdSealingUnavailable(earlier.reason, path) }
    }
    const published = publishRecordExclusively(context.statePath, earlier.stored)
    if (published === 'published') {
      context.log(`[secrets] Kept the credential key saved in ${path}.`)
    }
    return published === 'published' || published === 'exists'
      ? 'adopt'
      : context.unavailable(published)
  }
  return null
}

export async function resolveState(
  options: LoftdSecretStorePrepareOptions,
  log: (message: string) => void
): Promise<StoreState> {
  const platform = options.platform ?? process.platform
  const env = options.env ?? process.env
  if ((env.AGENT_LOFT_HEADLESS_SECRET_STORE ?? env[ORCAD_PLAINTEXT_SECRETS_ENV]) === 'plaintext') {
    return { kind: 'plaintext', reason: describeLoftdPlaintextOptOut() }
  }
  // Disposable runs must not alter persistent keys or re-seal credentials that outlive them.
  if (
    options.userDataPath &&
    (options.isTemporaryKeyDir ?? isTemporaryKeyDir)(options.userDataPath)
  ) {
    return { kind: 'plaintext', reason: describeLoftdDisposableProfile() }
  }
  const machineId = (options.machineIdentity ?? profileStateAccessMachineIdentity)()
  const statePath = join(options.keyDir, loftdSecretStateFileName(machineId))
  const context: Context = {
    machineId,
    statePath,
    legacyKeyring: () =>
      options.legacyKeyring === undefined
        ? resolveLoftdLegacyKeyringReader(platform, env)
        : options.legacyKeyring,
    log,
    unavailable: (reason) => ({
      kind: 'unavailable',
      message: describeLoftdSealingUnavailable(reason, statePath)
    })
  }
  // Reload the winning record after publication races or migration.
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const existing = readStoredRecord(statePath)
    if (existing.kind === 'record') {
      const loaded = await loadStoredRecord(existing.stored, context)
      if (loaded !== 'reload') {
        return loaded
      }
      continue
    }
    if (existing.kind === 'unreadable') {
      return context.unavailable(existing.reason)
    }
    const earlier = adoptEarlierRecord(options.keyDir, machineId, context)
    if (earlier === 'adopt') {
      continue
    }
    if (earlier) {
      return earlier
    }
    const record = newFileRecord(machineId)
    // A key that never reaches disk would lose every sealed credential on restart.
    const published = publishRecordExclusively(statePath, record)
    if (published === 'published') {
      continue
    }
    if (published !== 'exists') {
      return context.unavailable(published)
    }
  }
  return context.unavailable('another server kept replacing its key record')
}
