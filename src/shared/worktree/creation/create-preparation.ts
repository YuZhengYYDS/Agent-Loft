import {
  LEGACY_WORKTREE_CREATE_PREPARATION_LOCK_PREFIX,
  LEGACY_WORKTREE_PREPARATION_DIR,
  LEGACY_WORKTREE_PREP_FILE
} from '../../legacy/orca-persisted-names'
import { LOFT_HIDDEN_FILE_NAMES } from '../../loft-persisted-names'
export const WORKTREE_CREATE_PREPARATION_DIRECTORY = LEGACY_WORKTREE_PREPARATION_DIR
export const WORKTREE_CREATE_PREPARATION_MARKER_SUFFIX = LOFT_HIDDEN_FILE_NAMES.worktreePrep
// A 1.7.x app that died mid-create left its marker under the old name; cleanup still reads it.
const MARKER_SUFFIXES = [WORKTREE_CREATE_PREPARATION_MARKER_SUFFIX, LEGACY_WORKTREE_PREP_FILE]
export const WORKTREE_CREATE_PREPARATION_LOCK_PREFIX =
  LEGACY_WORKTREE_CREATE_PREPARATION_LOCK_PREFIX
const WORKTREE_CREATE_PREPARATION_ID_PATTERN =
  /^([1-9]\d*)-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

// Appended last so older builds, which read only the pid field, still parse the reason.
const WORKTREE_CREATE_PREPARATION_MACHINE_FIELD = ':machine='

/** Machine identity scopes a PID when several hosts see the same shared-disk repo. */
export function createWorktreePreparationLockReason(
  sessionId: string,
  machineIdentity?: string | null
): string {
  const machine = machineIdentity
    ? `${WORKTREE_CREATE_PREPARATION_MACHINE_FIELD}${machineIdentity}`
    : ''
  return `${WORKTREE_CREATE_PREPARATION_LOCK_PREFIX}${process.pid}:${sessionId}${machine}`
}

/** Null for reasons older builds wrote, or a writer that could not read its machine identity. */
export function parseWorktreePreparationOwnerMachine(lockReason?: string): string | null {
  if (!lockReason || parseWorktreePreparationOwnerPid(lockReason) === null) {
    return null
  }
  const at = lockReason.indexOf(WORKTREE_CREATE_PREPARATION_MACHINE_FIELD)
  return at === -1
    ? null
    : lockReason.slice(at + WORKTREE_CREATE_PREPARATION_MACHINE_FIELD.length) || null
}

export function parseWorktreePreparationOwnerPid(lockReason?: string): number | null {
  if (!lockReason?.startsWith(WORKTREE_CREATE_PREPARATION_LOCK_PREFIX)) {
    return null
  }
  const pid = Number(lockReason.slice(WORKTREE_CREATE_PREPARATION_LOCK_PREFIX.length).split(':')[0])
  return Number.isSafeInteger(pid) && pid > 0 ? pid : null
}

export function parseWorktreePreparationIdOwnerPid(preparationId: string): number | null {
  const match = WORKTREE_CREATE_PREPARATION_ID_PATTERN.exec(preparationId)
  if (!match) {
    return null
  }
  const pid = Number(match[1])
  return Number.isSafeInteger(pid) && pid > 0 ? pid : null
}

export function parseWorktreePreparationMarkerFilename(
  entryName: string
): { preparationId: string; ownerPid: number } | null {
  const suffix = MARKER_SUFFIXES.find((candidate) => entryName.endsWith(candidate))
  if (!suffix) {
    return null
  }
  const preparationId = entryName.slice(0, -suffix.length)
  const ownerPid = parseWorktreePreparationIdOwnerPid(preparationId)
  return ownerPid === null ? null : { preparationId, ownerPid }
}

export function parseWorktreePreparationPathOwnerPid(path: string): number | null {
  const pathParts = path.split(/[\\/]+/)
  const preparationIndex = pathParts.lastIndexOf(WORKTREE_CREATE_PREPARATION_DIRECTORY)
  if (preparationIndex === -1) {
    return null
  }
  const preparationId = pathParts[preparationIndex + 1]
  return preparationId ? parseWorktreePreparationIdOwnerPid(preparationId) : null
}

export function isWorktreeCreatePreparation(worktree: {
  path: string
  lockReason?: string
  branch?: string
}): boolean {
  // Only the Git lock reason proves preparation ownership; user-chosen paths must never authorize hiding or force-removal. A pre-lock crash leaves manual cleanup, not deletion authority.
  return parseWorktreePreparationOwnerPid(worktree.lockReason) !== null
}
