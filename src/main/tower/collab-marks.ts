// Living Pixel Tower: what the collaboration hook already played, in its own file beside the tower
// state. Losing it only means a repeat may play again and the item events start over at the newest
// one, so no read or write of it ever fails the tower.
import { mkdir, readFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { writePluginFileAtomically } from '../plugins/installation/plugin-atomic-file-write'
import { isRecord } from './collab-orchestration-hook'

export const TOWER_COLLAB_MARKS_FILE_NAME = 'tower-collab-marks.json'

/** How many played event ids are remembered, newest last. */
export const TOWER_COLLAB_PLAYED_ID_LIMIT = 256

const MARKS_VERSION = 1

export type TowerCollabMarks = {
  /**
   * Every `item_events` row up to this id was examined, in order. Null before the first baseline:
   * the source then starts at the newest event and plays nothing older.
   */
  itemEventCursor: number | null
  /** The last played event ids, oldest first, at most TOWER_COLLAB_PLAYED_ID_LIMIT. */
  playedIds: readonly string[]
}

export type TowerCollabMarksStorage = {
  /** Never rejects: a missing or unusable file reads as no marks. */
  load(): Promise<TowerCollabMarks>
  save(marks: TowerCollabMarks): Promise<void>
}

export function emptyTowerCollabMarks(): TowerCollabMarks {
  return { itemEventCursor: null, playedIds: [] }
}

function readMarks(parsed: unknown): TowerCollabMarks {
  if (!isRecord(parsed)) {
    return emptyTowerCollabMarks()
  }
  const { version, itemEventCursor, playedIds } = parsed
  if (
    version !== MARKS_VERSION ||
    !Array.isArray(playedIds) ||
    !playedIds.every((id): id is string => typeof id === 'string')
  ) {
    return emptyTowerCollabMarks()
  }
  // A file from before the cursor has none; a cursor that is no event id is as good as none.
  const cursor =
    typeof itemEventCursor === 'number' &&
    Number.isSafeInteger(itemEventCursor) &&
    itemEventCursor >= 0
      ? itemEventCursor
      : null
  return { itemEventCursor: cursor, playedIds: playedIds.slice(-TOWER_COLLAB_PLAYED_ID_LIMIT) }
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
