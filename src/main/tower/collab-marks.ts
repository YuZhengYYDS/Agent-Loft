// Living Pixel Tower: what the collaboration hook already played, in its own file beside the tower
// state. Losing it only means a repeat may play again, so no read or write of it ever fails the tower.
import { mkdir, readFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { writePluginFileAtomically } from '../plugins/installation/plugin-atomic-file-write'
import { isRecord } from './collab-orchestration-hook'

export const TOWER_COLLAB_MARKS_FILE_NAME = 'tower-collab-marks.json'

/** How many played event ids are remembered, newest last. */
export const TOWER_COLLAB_PLAYED_ID_LIMIT = 256

const MARKS_VERSION = 1

export type TowerCollabMarks = {
  /** The newest `item_events` id a team-complete was played for. */
  lastItemEventId: number
  /** The last played event ids, oldest first, at most TOWER_COLLAB_PLAYED_ID_LIMIT. */
  playedIds: readonly string[]
}

export type TowerCollabMarksStorage = {
  /** Never rejects: a missing or unusable file reads as no marks. */
  load(): Promise<TowerCollabMarks>
  save(marks: TowerCollabMarks): Promise<void>
}

export function emptyTowerCollabMarks(): TowerCollabMarks {
  return { lastItemEventId: 0, playedIds: [] }
}

function readMarks(parsed: unknown): TowerCollabMarks {
  if (!isRecord(parsed)) {
    return emptyTowerCollabMarks()
  }
  const { version, lastItemEventId, playedIds } = parsed
  if (
    version !== MARKS_VERSION ||
    typeof lastItemEventId !== 'number' ||
    !Number.isSafeInteger(lastItemEventId) ||
    lastItemEventId < 0 ||
    !Array.isArray(playedIds) ||
    !playedIds.every((id): id is string => typeof id === 'string')
  ) {
    return emptyTowerCollabMarks()
  }
  return { lastItemEventId, playedIds: playedIds.slice(-TOWER_COLLAB_PLAYED_ID_LIMIT) }
}

async function writeAtomically(target: string, contents: string): Promise<void> {
  await mkdir(dirname(target), { recursive: true })
  await writePluginFileAtomically(target, contents)
}

export function createTowerCollabMarksFile(
  path: string,
  write: (path: string, contents: string) => Promise<void> = writeAtomically
): TowerCollabMarksStorage {
  return {
    async load() {
      try {
        return readMarks(JSON.parse(await readFile(path, 'utf8')))
      } catch {
        return emptyTowerCollabMarks()
      }
    },
    save: (marks) => write(path, JSON.stringify({ version: MARKS_VERSION, ...marks }))
  }
}
