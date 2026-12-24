// The tower's one file in the profile folder. A file this build cannot use stays in place and is
// backed up (or moved aside when it cannot be copied) before the first save replaces it.
import { lstat, mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { z } from 'zod'
import { isDefinitiveAbsence } from '../../shared/errors/definitive-filesystem-absence'
import { errnoCodeOrUnknown } from '../../shared/errors/errno-code'
import { lazyZodSchema } from '../../shared/schema/lazy-zod-schema'
import { TOWER_ACCEPTED_REQUEST_LIMIT } from '../../shared/tower/tower-intent-validation'
import { normalizeTowerState } from '../../shared/tower/tower-normalize'
import { emptyTowerState } from '../../shared/tower/tower-state-reducer'
import { TOWER_SCHEMA_VERSION, type TowerState } from '../../shared/tower/tower-state-contract'
import { writePluginFileAtomically } from '../plugins/installation/plugin-atomic-file-write'
import {
  towerMemberProfileSchema,
  towerSeatRefSchema,
  towerSessionSourceSchema,
  towerStoredId,
  towerText
} from './tower-intent-schema'

export const TOWER_STATE_FILE_NAME = 'tower-state.json'

// Shape only, and never stricter than what the reducer can write: every count and length here is a
// shared limit the reducer enforces too, and members and hosts have none.
const TowerStateSchema = lazyZodSchema(() => {
  const seat = towerSeatRefSchema().nullable()
  const member = z.object({
    memberId: towerStoredId(),
    employeeNo: z.number().int().min(1),
    source: z.discriminatedUnion('kind', [
      z.object({ kind: z.literal('bot'), hostId: towerStoredId(), botId: towerStoredId() }),
      towerSessionSourceSchema()
    ]),
    presence: z.enum(['active', 'removed', 'retired']),
    seat,
    lastSeat: seat,
    joinedAt: z.number().finite(),
    lastKnownName: towerText(),
    roleOverride: towerText().nullable(),
    profile: towerMemberProfileSchema().nullable()
  })
  return z.object({
    schemaVersion: z.literal(TOWER_SCHEMA_VERSION),
    revision: z.number().int().min(0),
    nextEmployeeNo: z.number().int().min(1),
    commanderMemberId: towerStoredId().nullable(),
    // Absent in a file written before the field existed: normalizeTowerState repairs it to null.
    commanderSince: z.number().finite().nullable().optional(),
    commanderChosenByOwner: z.boolean(),
    members: z.array(member),
    acceptedRequests: z
      .array(z.object({ requestId: towerStoredId(), memberId: towerStoredId().nullable() }))
      .max(TOWER_ACCEPTED_REQUEST_LIMIT),
    listingReadAt: z.record(towerStoredId(), z.number().finite().positive())
  })
})

const VersionedSchema = lazyZodSchema(() => z.object({ schemaVersion: z.number().int() }))

/** The one rule normalizeTowerState does not look at. */
function brokenInvariant(state: TowerState): string | null {
  const requests = new Set(state.acceptedRequests.map((request) => request.requestId))
  return requests.size === state.acceptedRequests.length ? null : 'a request id is recorded twice'
}

export type TowerStateRead =
  | { kind: 'ok'; state: TowerState; repaired: boolean }
  | { kind: 'newer'; schemaVersion: number }
  | { kind: 'invalid'; reason: unknown }

/** What a parsed file is worth: shape first, then normalizeTowerState, then what it leaves unchecked. */
export function readTowerState(parsed: unknown): TowerStateRead {
  const versioned = VersionedSchema.safeParse(parsed)
  if (versioned.success && versioned.data.schemaVersion > TOWER_SCHEMA_VERSION) {
    return { kind: 'newer', schemaVersion: versioned.data.schemaVersion }
  }
  const shaped = TowerStateSchema.safeParse(parsed)
  if (!shaped.success) {
    return { kind: 'invalid', reason: shaped.error.issues[0] }
  }
  const normalized = normalizeTowerState(shaped.data)
  if (normalized.kind === 'unrecoverable') {
    return { kind: 'invalid', reason: normalized.reason }
  }
  const broken = brokenInvariant(normalized.state)
  return broken ? { kind: 'invalid', reason: broken } : normalized
}

export type TowerStateFileDeps = {
  /** Must leave the old file whole when it fails. */
  write?: (path: string, contents: string) => Promise<void>
  /** Creates a new file, failing with EEXIST when the name is taken. */
  createBackup?: (path: string, bytes: Buffer) => Promise<void>
  /** Renames a file that cannot be copied, failing with EEXIST when the name is taken. */
  moveAside?: (from: string, to: string) => Promise<void>
  now?: () => number
  log?: (message: string, detail?: unknown) => void
}

export type TowerStateStorage = {
  /** Rejects only when a repaired file could not be saved; the caller must then not write. */
  load(): Promise<TowerState>
  /** True after a load that found no usable file (missing, unreadable, corrupt or newer) and gave the empty state. */
  loadedFallback(): boolean
  /** True after a load that found a file it could not use, left in place, and until a save replaces it. */
  loadedUnreadable(): boolean
  /** Rejects, writing nothing, for a state that load would not give back exactly as it is. */
  save(state: TowerState): Promise<void>
}

const UNREADABLE_BACKUP_TAG = 'unreadable'
const UNREADABLE_BACKUPS_KEPT = 3

async function createBackupFile(path: string, bytes: Buffer): Promise<void> {
  await writeFile(path, bytes, { flag: 'wx', mode: 0o600 })
}

/** Rename that fails with EEXIST instead of replacing what holds the name. */
async function moveAsideNoClobber(from: string, to: string): Promise<void> {
  const taken = await lstat(to).then(
    () => true,
    (error: unknown) => {
      if (isDefinitiveAbsence(error)) {
        return false
      }
      throw error
    }
  )
  if (taken) {
    throw Object.assign(new Error(`${to} exists`), { code: 'EEXIST' })
  }
  await rename(from, to)
}

async function writeAtomically(target: string, contents: string): Promise<void> {
  await mkdir(dirname(target), { recursive: true })
  // Temp file then rename; the helper is not specific to plugins.
  await writePluginFileAtomically(target, contents)
}

export function createTowerStateFile(
  path: string,
  deps: TowerStateFileDeps = {}
): TowerStateStorage {
  const write = deps.write ?? writeAtomically
  const now = deps.now ?? Date.now
  const log = deps.log ?? ((message, detail) => console.error(message, detail ?? ''))

  const createBackup = deps.createBackup ?? createBackupFile

  const moveAside = deps.moveAside ?? moveAsideNoClobber
  const folder = dirname(path)
  const prefix = `${basename(path)}.${UNREADABLE_BACKUP_TAG}-`

  /** `<file>.unreadable-<UTC time>`, with a counter when that name is taken, so no backup replaces another. */
  const placeNewBackup = async (place: (backup: string) => Promise<void>): Promise<string> => {
    const stamp = new Date(now()).toISOString().replace(/[-:.]/g, '')
    for (let attempt = 0; attempt < 100; attempt++) {
      const backup = `${path}.${UNREADABLE_BACKUP_TAG}-${stamp}${attempt === 0 ? '' : `-${attempt}`}`
      try {
        await place(backup)
        return backup
      } catch (error) {
        if (errnoCodeOrUnknown(error) !== 'EEXIST') {
          throw error
        }
      }
    }
    throw new Error(`No free backup name for ${path}`)
  }

  const keptBackups = async (): Promise<string[]> =>
    (await readdir(folder, { withFileTypes: true }))
      .filter((entry) => entry.isFile() && entry.name.startsWith(prefix))
      .map((entry) => entry.name)
      .sort()

  /** A new copy, or null when a backup already holds these bytes. */
  const copyUnlessKept = async (): Promise<string | null> => {
    const bytes = await readFile(path)
    for (const name of await keptBackups()) {
      const earlier = await readFile(join(folder, name)).catch(() => null)
      if (earlier?.equals(bytes)) {
        return null
      }
    }
    return placeNewBackup((backup) => createBackup(backup, bytes))
  }

  /** Copies the file in place to `<file>.unreadable-<UTC time>` unless a backup already holds its
   *  bytes, or moves it there when it cannot be copied, then keeps the newest few. A failure is
   *  logged: the owner's change still goes ahead. */
  const backUpUnreadable = async (): Promise<void> => {
    let backup: string | null
    try {
      backup = await copyUnlessKept()
    } catch (copyError) {
      try {
        backup = await placeNewBackup((target) => moveAside(path, target))
      } catch (moveError) {
        log('[tower] could not back up the tower state it could not read; replacing it anyway', {
          copyError,
          moveError
        })
        return
      }
    }
    if (backup === null) {
      return
    }
    const made = basename(backup)
    log(`[tower] kept the tower state it could not read as ${made} before replacing it`)
    try {
      // The one just made is always kept, even when older names sort after it.
      const others = (await keptBackups()).filter((name) => name !== made)
      const stale = others.slice(0, Math.max(0, others.length - (UNREADABLE_BACKUPS_KEPT - 1)))
      await Promise.all(stale.map((name) => rm(join(folder, name), { force: true })))
    } catch (error) {
      log('[tower] could not remove older backups of the tower state', error)
    }
  }

  let fellBack = false
  // The file on disk could not be used and is still there: back it up before the first save.
  let unreadable = false
  return {
    loadedFallback: () => fellBack,
    loadedUnreadable: () => unreadable,
    async load() {
      fellBack = true
      unreadable = false
      let text: string
      try {
        text = await readFile(path, 'utf8')
      } catch (error) {
        if (isDefinitiveAbsence(error)) {
          return emptyTowerState()
        }
        unreadable = true
        log(`[tower] ${path} could not be read; left in place, starting empty`, error)
        return emptyTowerState()
      }
      let parsed: unknown
      try {
        parsed = JSON.parse(text)
      } catch {
        parsed = undefined
      }
      const read = readTowerState(parsed)
      if (read.kind === 'newer') {
        unreadable = true
        log(
          `[tower] ${path} has schemaVersion ${read.schemaVersion}, newer than ${TOWER_SCHEMA_VERSION}; left untouched in place, starting empty`
        )
        return emptyTowerState()
      }
      if (read.kind === 'invalid') {
        unreadable = true
        log(
          `[tower] ${path} is not a valid tower state; left in place, starting empty`,
          read.reason
        )
        return emptyTowerState()
      }
      fellBack = false
      if (read.repaired) {
        // Saved before anyone is served it, so what windows see is what a restart reads.
        await write(path, JSON.stringify(read.state))
        log(`[tower] ${path} was repaired on load and saved (now revision ${read.state.revision})`)
      }
      return read.state
    },
    async save(state) {
      const text = JSON.stringify(state)
      // A last guard: the limits are enforced by the reducer, this only keeps a gap from reaching the disk.
      const stored: unknown = JSON.parse(text)
      const back = readTowerState(stored)
      if (back.kind !== 'ok' || back.repaired || !isDeepStrictEqual(back.state, stored)) {
        throw new Error('Refusing to save a tower state that would not read back as written', {
          cause: back.kind === 'invalid' ? back.reason : back.kind
        })
      }
      if (unreadable) {
        await backUpUnreadable()
      }
      await write(path, text)
      unreadable = false
    }
  }
}
