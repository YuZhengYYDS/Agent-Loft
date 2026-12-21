// Resumed stale holders must prove their generation on-host before every step, preventing writes or release under a successor's fence.
import { LOFT_HOST_INSTALL_NAMES } from '../../../shared/loft-persisted-names'
import { AsyncLocalStorage } from 'node:async_hooks'
import { quotePosixShell } from '../../../shared/shell/launch/shell-argument-quoting'
import { isSshCommandExitError } from '../../ssh/remote-exec/remote-exec-command'

export const LOFTD_FENCE_OWNER_FILENAME = LOFT_HOST_INSTALL_NAMES.fenceOwner
export const ORCAD_FENCE_LOST_MARKER = '__ORCAD_FENCE_LOST__'
/** EX_TEMPFAIL: this superseded generation cannot retry its step. */
export const ORCAD_FENCE_LOST_EXIT = 75

/** `ownerFile` names a 1.7.x install's owner file; `outer` is that install's fence, held across the move off it. */
export type LoftdFence = { lockDir: string; token: string; ownerFile?: string; outer?: LoftdFence }

const scope = new AsyncLocalStorage<LoftdFence>()

export function runWithLoftdFence<T>(fence: LoftdFence, run: () => Promise<T>): Promise<T> {
  return scope.run(fence, run)
}

export function currentLoftdFence(): LoftdFence | null {
  return scope.getStore() ?? null
}

export class LoftdFenceLostError extends Error {
  constructor() {
    super(
      "This run's activation fence was taken over by another run, so it stopped before changing the host."
    )
    this.name = 'OrcadFenceLostError'
  }
}

export function posixLoftdFenceOwnedTest(fence: LoftdFence): string {
  const owner = quotePosixShell(
    `${fence.lockDir.replace(/\/+$/u, '')}/${fence.ownerFile ?? LOFTD_FENCE_OWNER_FILENAME}`
  )
  const owned = `[ "$(cat ${owner} 2>/dev/null)" = ${quotePosixShell(fence.token)} ]`
  return fence.outer ? `${posixLoftdFenceOwnedTest(fence.outer)} && ${owned}` : owned
}

export function posixLoftdFenceGuard(fence: LoftdFence): string {
  return `${posixLoftdFenceOwnedTest(fence)} || { echo ${ORCAD_FENCE_LOST_MARKER}; exit ${ORCAD_FENCE_LOST_EXIT}; };`
}

/** Use exit status and stdout; error messages quote commands containing the marker even when no guard failed. */
export function isLoftdFenceLost(error: unknown): boolean {
  if (!isSshCommandExitError(error)) {
    return false
  }
  // `powershell -Command` reports any nonzero native exit as 1.
  const exited = error.exitCode === ORCAD_FENCE_LOST_EXIT || error.exitCode === 1
  return exited && error.stdout.trim().split(/\r?\n/u).at(-1) === ORCAD_FENCE_LOST_MARKER
}
