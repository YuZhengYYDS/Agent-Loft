// The tower's one file in the profile folder. A file this build cannot use is moved aside, never overwritten.
import { lstat, mkdir, readFile, rename } from 'node:fs/promises'
import { dirname } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { z } from 'zod'
import { isDefinitiveAbsence } from '../../shared/errors/definitive-filesystem-absence'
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
  now?: () => number
  log?: (message: string, detail?: unknown) => void
}

export type TowerStateStorage = {
  /** Rejects only when a bad file could not be moved aside or a repaired one not saved; the caller must then not write. */
  load(): Promise<TowerState>
  /** True after a load that found no usable file (missing, unreadable, corrupt or newer) and gave the empty state. */
  loadedFallback(): boolean
  /** Rejects, writing nothing, for a state that load would not give back exactly as it is. */
  save(state: TowerState): Promise<void>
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

  /** `<file>.<reason>-<UTC time>`, with a counter when that name is taken, so no backup replaces another. */
  const moveAside = async (reason: string): Promise<string> => {
    const stamp = new Date(now()).toISOString().replace(/[-:.]/g, '')
    for (let attempt = 0; attempt < 100; attempt++) {
      const backup = `${path}.${reason}-${stamp}${attempt === 0 ? '' : `-${attempt}`}`
      try {
        await lstat(backup)
      } catch (error) {
        if (!isDefinitiveAbsence(error)) {
          throw error
        }
        await rename(path, backup)
        return backup
      }
    }
    throw new Error(`No free backup name for ${path}`)
  }

  let fellBack = false
  return {
    loadedFallback: () => fellBack,
    async load() {
      fellBack = true
      let text: string
      try {
        text = await readFile(path, 'utf8')
      } catch (error) {
        if (isDefinitiveAbsence(error)) {
          return emptyTowerState()
        }
        const backup = await moveAside('unreadable')
        log(`[tower] ${path} could not be read; kept as ${backup}, starting empty`, error)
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
        const backup = await moveAside(`newer-v${read.schemaVersion}`)
        log(
          `[tower] ${path} has schemaVersion ${read.schemaVersion}, newer than ${TOWER_SCHEMA_VERSION}; kept untouched as ${backup}, starting empty`
        )
        return emptyTowerState()
      }
      if (read.kind === 'invalid') {
        const backup = await moveAside('corrupt')
        log(
          `[tower] ${path} is not a valid tower state; kept as ${backup}, starting empty`,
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
      await write(path, text)
    }
  }
}
