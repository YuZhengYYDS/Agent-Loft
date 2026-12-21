import { dirname } from 'node:path'
import {
  journalRootForProfileFolder,
  movedWorkspaces,
  readWorkspaceMoveJournal
} from '../../../legacy-migration/workspace-move-journal'
import { rewriteMovedPaths } from '../../../legacy-migration/workspace-move-paths'

/**
 * The 1.8.0/workspace-folders step moved workspace folders and journaled them; every saved
 * record that names one by path (repo and workspace records, terminal and session records,
 * automations) reads the new path here, and the next save writes it.
 */
export function withMovedWorkspacePaths<T>(
  loaded: T,
  runtime: { dataFile: string; loadNeedsSave: boolean }
): T {
  const moves = movedWorkspaces(
    readWorkspaceMoveJournal(journalRootForProfileFolder(dirname(runtime.dataFile)))
  )
  if (moves.length === 0) {
    return loaded
  }
  const next = rewriteMovedPaths(loaded, moves)
  if (next !== loaded) {
    runtime.loadNeedsSave = true
  }
  return next
}
