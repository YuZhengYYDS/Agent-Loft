import { lstatSync, readFileSync, rmdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { LEGACY_DOT_DIR } from '../../shared/legacy/orca-persisted-names'
import { LOFT_DOT_DIR } from '../../shared/loft-persisted-names'
import { moveLegacyPath } from './legacy-moves'

// Files Agent Loft keeps in a user's folder move from `<folder>/.orca/<entry>` to
// `<folder>/.agent-loft/<entry>` the first time it reads them. These folders are users' repositories:
// only the named entry moves, and nothing moves through a symlinked folder.

function isRealDirectory(path: string): boolean | null {
  try {
    const stats = lstatSync(path)
    return stats.isDirectory() && !stats.isSymbolicLink()
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'ENOENT' ? null : false
  }
}

const LEGACY_IGNORE_LINE = new RegExp(`^${LEGACY_DOT_DIR.replace('.', '\\.')}/?$`, 'u')

/** Agent Loft wrote a `.orca` line into the folder's .gitignore (issue command); keep its files ignored. */
function updateIgnoreFile(folder: string, legacyDirGone: boolean): void {
  const path = join(folder, '.gitignore')
  let content: string
  try {
    content = readFileSync(path, 'utf8')
  } catch {
    return
  }
  const lines = content.split('\n')
  const index = lines.findIndex((line) => LEGACY_IGNORE_LINE.test(line.trim()))
  if (index === -1) {
    return
  }
  const hasCurrent = lines.some(
    (line) => line.trim() === LOFT_DOT_DIR || line.trim() === `${LOFT_DOT_DIR}/`
  )
  if (legacyDirGone) {
    lines.splice(index, 1, ...(hasCurrent ? [] : [LOFT_DOT_DIR]))
  } else if (!hasCurrent) {
    lines.splice(index + 1, 0, LOFT_DOT_DIR)
  } else {
    return
  }
  writeFileSync(path, lines.join('\n'), 'utf8')
}

/** Moves `<folder>/.orca/<entry>` to `<folder>/.agent-loft/<entry>`; best effort, never throws. */
export function adoptWorkspaceEntry(folder: string, entry: string): void {
  const legacyDir = join(folder, LEGACY_DOT_DIR)
  const from = join(legacyDir, entry)
  try {
    if (
      isRealDirectory(legacyDir) !== true ||
      isRealDirectory(join(folder, LOFT_DOT_DIR)) === false
    ) {
      return
    }
    try {
      lstatSync(from)
    } catch {
      return
    }
    const outcome = moveLegacyPath(from, join(folder, LOFT_DOT_DIR, entry), {
      log: (message) => console.warn(`[legacy-migration] ${message}`)
    })
    if (outcome === 'absent' || outcome === 'kept-both') {
      return
    }
    let legacyDirGone = false
    try {
      rmdirSync(legacyDir)
      legacyDirGone = true
    } catch {}
    updateIgnoreFile(folder, legacyDirGone)
  } catch (error) {
    console.warn(`[legacy-migration] could not move ${from}:`, error)
  }
}

/** `<folder>/.agent-loft/<entry>`, after moving it from `.orca` if only the old one exists. */
export function workspaceLoftPath(folder: string, entry: string): string {
  adoptWorkspaceEntry(folder, entry)
  return join(folder, LOFT_DOT_DIR, entry)
}
