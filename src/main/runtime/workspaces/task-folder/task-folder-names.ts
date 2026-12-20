import {
  LEGACY_DOT_DIR,
  LEGACY_TASK_FOLDER_FILE
} from '../../../../shared/legacy/orca-persisted-names'
import { LOFT_DOT_DIR, LOFT_HIDDEN_FILE_NAMES } from '../../../../shared/loft-persisted-names'
import { adoptLegacyFile } from '../../../legacy-migration/legacy-moves'

export const TASK_FOLDER_FILE = LOFT_HIDDEN_FILE_NAMES.taskFolder

/** Entries of a task folder root that are Agent Loft's own, under 1.8.0 and 1.7.x names. */
export const TASK_FOLDER_OWN_ENTRIES: readonly string[] = [
  TASK_FOLDER_FILE,
  LEGACY_TASK_FOLDER_FILE,
  LOFT_DOT_DIR,
  LEGACY_DOT_DIR
]

export const TASK_FOLDER_DOT_DIRS: readonly string[] = [LOFT_DOT_DIR, LEGACY_DOT_DIR]

/** The task folder record's path; a 1.7.x record is moved to the 1.8.0 name first. */
export function taskFolderManifestPath(taskFolderRoot: string): string {
  return adoptLegacyFile(taskFolderRoot, LEGACY_TASK_FOLDER_FILE, TASK_FOLDER_FILE)
}
