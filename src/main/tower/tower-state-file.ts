// The tower's one file in the profile folder. A file this build cannot use is moved aside, never overwritten.
import { lstat, mkdir, readFile, rename } from 'node:fs/promises'
import { dirname } from 'node:path'
import { z } from 'zod'
import { isDefinitiveAbsence } from '../../shared/errors/definitive-filesystem-absence'
import { lazyZodSchema } from '../../shared/schema/lazy-zod-schema'
import { emptyTowerState } from '../../shared/tower/tower-state-reducer'
import {
  TOWER_ACCEPTED_REQUEST_LIMIT,
  TOWER_SCHEMA_VERSION,
  type TowerState
} from '../../shared/tower/tower-state-contract'
import { writePluginFileAtomically } from '../plugins/installation/plugin-atomic-file-write'
import {
  towerMemberProfileSchema,
  towerSeatRefSchema,
  towerSessionSourceSchema
} from './tower-intent-schema'

export const TOWER_STATE_FILE_NAME = 'tower-state.json'

const TowerStateSchema = lazyZodSchema(() => {
  const seat = towerSeatRefSchema().nullable()
  const member = z.object({
    memberId: z.string().min(1),
    employeeNo: z.number().int().min(1),
    source: z.discriminatedUnion('kind', [
      z.object({ kind: z.literal('bot'), hostId: z.string().min(1), botId: z.string().min(1) }),
      towerSessionSourceSchema()
    ]),
    presence: z.enum(['active', 'removed', 'retired']),
    seat,
    lastSeat: seat,
    joinedAt: z.number().finite(),
    lastKnownName: z.string(),
    roleOverride: z.string().nullable(),
    profile: towerMemberProfileSchema().nullable()
  })
  return z.object({
    schemaVersion: z.literal(TOWER_SCHEMA_VERSION),
    revision: z.number().int().min(0),
    nextEmployeeNo: z.number().int().min(1),
    commanderMemberId: z.string().min(1).nullable(),
    commanderChosenByOwner: z.boolean(),
    members: z.array(member),
    acceptedRequests: z
      .array(z.object({ requestId: z.string().min(1), memberId: z.string().min(1).nullable() }))
      .max(TOWER_ACCEPTED_REQUEST_LIMIT)
  })
})

const VersionedSchema = lazyZodSchema(() => z.object({ schemaVersion: z.number().int() }))

/** Shape alone does not keep the promises the office makes: one person per seat, numbers never reused, a request applied once. */
function keepsTowerInvariants(state: TowerState): boolean {
  const ids = new Set<string>()
  const numbers = new Set<number>()
  const seats = new Set<string>()
  for (const member of state.members) {
    const seat = member.seat ? `${member.seat.floor}:${member.seat.seat}` : null
    if (
      ids.has(member.memberId) ||
      numbers.has(member.employeeNo) ||
      member.employeeNo >= state.nextEmployeeNo ||
      (seat !== null && (seats.has(seat) || member.presence !== 'active'))
    ) {
      return false
    }
    ids.add(member.memberId)
    numbers.add(member.employeeNo)
    if (seat !== null) {
      seats.add(seat)
    }
  }
  const requests = new Set(state.acceptedRequests.map((request) => request.requestId))
  return requests.size === state.acceptedRequests.length
}

function futureSchemaVersion(parsed: unknown): number | null {
  const versioned = VersionedSchema.safeParse(parsed)
  return versioned.success && versioned.data.schemaVersion > TOWER_SCHEMA_VERSION
    ? versioned.data.schemaVersion
    : null
}

export type TowerStateFileDeps = {
  /** Must leave the old file whole when it fails. */
  write?: (path: string, contents: string) => Promise<void>
  now?: () => number
  log?: (message: string, detail?: unknown) => void
}

export type TowerStateStorage = {
  /** Rejects only when a bad file could not be moved aside; the caller must then not write. */
  load(): Promise<TowerState>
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

  return {
    async load() {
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
      const newer = futureSchemaVersion(parsed)
      if (newer !== null) {
        const backup = await moveAside(`newer-v${newer}`)
        log(
          `[tower] ${path} has schemaVersion ${newer}, newer than ${TOWER_SCHEMA_VERSION}; kept untouched as ${backup}, starting empty`
        )
        return emptyTowerState()
      }
      const state = TowerStateSchema.safeParse(parsed)
      if (state.success && keepsTowerInvariants(state.data)) {
        return state.data
      }
      const backup = await moveAside('corrupt')
      log(
        `[tower] ${path} is not a valid tower state; kept as ${backup}, starting empty`,
        state.success ? 'broken invariant' : state.error.issues[0]
      )
      return emptyTowerState()
    },
    save(state) {
      return write(path, JSON.stringify(state))
    }
  }
}
