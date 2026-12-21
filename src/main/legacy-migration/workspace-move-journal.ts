import { readFileSync, realpathSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { durableWriteTempPath, writeFileDurableSync } from '../filesystem/durable-file-write'
import type { WorkspaceMove } from './workspace-move-paths'

export const WORKSPACE_MOVE_JOURNAL_FILE = 'agent-loft-workspace-moves.json'

export type JournaledMove = WorkspaceMove & {
  /** The repository that owns the worktree: `git worktree repair` runs from it. */
  mainRepo: string
  /** The folder as git spells it when that differs from `from` (a symlinked home). */
  realFrom?: string
  /** `planned`: the folder may or may not have moved yet. `moved`: it is at `to`. */
  state: 'planned' | 'moved'
}

export type WorkspaceMoveNotice = { path: string; reason: string }

export type WorkspaceMoveJournal = {
  version: 1
  moves: JournaledMove[]
  /** Busy workspaces: tried again on a later start. */
  waiting: WorkspaceMoveNotice[]
  /** Workspaces that will stay where they are, with the reason. */
  skipped: WorkspaceMoveNotice[]
}

export function emptyJournal(): WorkspaceMoveJournal {
  return { version: 1, moves: [], waiting: [], skipped: [] }
}

function notices(value: unknown): WorkspaceMoveNotice[] {
  return Array.isArray(value)
    ? value.filter(
        (item): item is WorkspaceMoveNotice =>
          typeof item?.path === 'string' && typeof item?.reason === 'string'
      )
    : []
}

export function readWorkspaceMoveJournal(root: string): WorkspaceMoveJournal {
  try {
    const parsed = JSON.parse(readFileSync(join(root, WORKSPACE_MOVE_JOURNAL_FILE), 'utf8'))
    if (parsed?.version !== 1 || !Array.isArray(parsed.moves)) {
      return emptyJournal()
    }
    return {
      version: 1,
      moves: parsed.moves.filter(
        (move: JournaledMove) =>
          typeof move?.from === 'string' &&
          typeof move?.to === 'string' &&
          typeof move?.mainRepo === 'string' &&
          (move.state === 'planned' || move.state === 'moved')
      ),
      waiting: notices(parsed.waiting),
      skipped: notices(parsed.skipped)
    }
  } catch {
    return emptyJournal()
  }
}

export function writeWorkspaceMoveJournal(root: string, journal: WorkspaceMoveJournal): void {
  const path = join(root, WORKSPACE_MOVE_JOURNAL_FILE)
  writeFileDurableSync(
    durableWriteTempPath(path),
    path,
    `${JSON.stringify(journal, null, 2)}\n`,
    0o600
  )
}

/** The folder the journal lives in for a profile data folder (`<root>` or `<root>/profiles/<id>`). */
export function journalRootForProfileFolder(profileFolder: string): string {
  return basename(dirname(profileFolder)) === 'profiles'
    ? dirname(dirname(profileFolder))
    : profileFolder
}

export function movedWorkspaces(journal: WorkspaceMoveJournal): WorkspaceMove[] {
  return journal.moves
    .filter((move) => move.state === 'moved')
    .flatMap((move) => {
      const moves = [{ from: move.from, to: move.to }]
      if (move.realFrom && move.realFrom !== move.from) {
        let realTo = move.to
        try {
          realTo = realpathSync(move.to)
        } catch {}
        moves.push({ from: move.realFrom, to: realTo })
      }
      return moves
    })
}

export function readWorkspaceMoveNotices(
  root: string
): Pick<WorkspaceMoveJournal, 'waiting' | 'skipped'> {
  const { waiting, skipped } = readWorkspaceMoveJournal(root)
  return { waiting, skipped }
}
