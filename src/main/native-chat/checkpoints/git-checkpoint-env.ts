import type { GitAdmissionTier } from '../../../shared/rpc-contract/source-control/git-admission-tier-params'
import { gitExecFileAsync } from '../../git/command-runner/git-exec-file'
import { PATHSPEC_MODE_RESET_GIT_ENV } from '../../git/command-runner/git-environment/git-process-env'
import { parseWslPath } from '../../wsl/filesystem/unc-path-access'
import {
  LOFT_CHECKPOINT_AUTHOR_EMAIL,
  LOFT_CHECKPOINT_REFS_PREFIX,
  LOFT_PRODUCT_NAME
} from '../../../shared/loft-persisted-names'
import { LEGACY_CHECKPOINT_REFS_PREFIX } from '../../../shared/legacy/orca-persisted-names'

// 1.7.x guards a detached HEAD only against its own prefix, so 1.8.0 keeps writing it until 1.9.0.
export const CHECKPOINT_REFS_PREFIX = LEGACY_CHECKPOINT_REFS_PREFIX
export const CHECKPOINT_REFS_PREFIXES = [LOFT_CHECKPOINT_REFS_PREFIX, LEGACY_CHECKPOINT_REFS_PREFIX]

/** Each scope prefix again under every checkpoint ref prefix 1.7.x or 1.8.0 may have used. */
export function checkpointScopePrefixVariants(scopePrefixes: readonly string[]): string[] {
  const variants = new Set<string>()
  for (const scopePrefix of scopePrefixes) {
    const root = CHECKPOINT_REFS_PREFIXES.find((prefix) => scopePrefix.startsWith(`${prefix}/`))
    if (!root) {
      variants.add(scopePrefix)
      continue
    }
    for (const prefix of CHECKPOINT_REFS_PREFIXES) {
      variants.add(`${prefix}${scopePrefix.slice(root.length)}`)
    }
  }
  return [...variants]
}
export const GIT_INDEX_LOCKED_DETAIL =
  'Git is busy in this workspace (.git/index.lock is held). Wait for the other Git operation to finish and try again.'

export const CHECKPOINT_INDEX_CONFIG = [
  '-c',
  'core.fsmonitor=false',
  '-c',
  'sparse.expectFilesOutsideOfPatterns=false',
  '-c',
  'core.splitIndex=false',
  '-c',
  'splitIndex.sharedIndexExpire=never',
  '-c',
  'core.ignorestat=false'
] as const

export const CHECKPOINT_IDENTITY_ENV: NodeJS.ProcessEnv = {
  GIT_AUTHOR_NAME: LOFT_PRODUCT_NAME,
  GIT_AUTHOR_EMAIL: LOFT_CHECKPOINT_AUTHOR_EMAIL,
  GIT_COMMITTER_NAME: LOFT_PRODUCT_NAME,
  GIT_COMMITTER_EMAIL: LOFT_CHECKPOINT_AUTHOR_EMAIL
}

export type CheckpointGitTarget = {
  cwd: string
  wslDistro?: string | null
  signal?: AbortSignal
  timeoutMs?: number
  admissionTier?: GitAdmissionTier
}

export type CheckpointGitResult = {
  exitCode: number
  stdout: string
  stderr: string
}

export function checkpointLongPathsArgs(wslDistro?: string | null): readonly string[] {
  return process.platform === 'win32' && !wslDistro ? ['-c', 'core.longpaths=true'] : []
}

export function checkpointWslDistro(cwd: string, wslDistro?: string | null): string | undefined {
  return parseWslPath(cwd)?.distro ?? wslDistro ?? undefined
}

export function isGitIndexLockedError(error: unknown): boolean {
  const stderr =
    typeof error === 'object' && error !== null && 'stderr' in error
      ? String(error.stderr ?? '')
      : ''
  const message = error instanceof Error ? `${error.message} ${stderr}` : String(error)
  return /index\.lock|Unable to create '.*index\.lock'|Another git process seems to be running/i.test(
    message
  )
}

/** Run Git through Agent Loft's command runner so admission, WSL routing, and timeouts apply uniformly. */
export async function runCheckpointGit(
  target: CheckpointGitTarget,
  args: readonly string[],
  options: {
    env?: NodeJS.ProcessEnv
    stdin?: string
    allowNonZeroExit?: boolean
    maxBuffer?: number
    terminationBarrier?: boolean
  } = {}
): Promise<CheckpointGitResult> {
  const wslDistro = checkpointWslDistro(target.cwd, target.wslDistro)
  try {
    const result = await gitExecFileAsync([...args], {
      cwd: target.cwd,
      ...(wslDistro ? { wslDistro } : {}),
      ...(target.signal ? { signal: target.signal } : {}),
      ...(target.timeoutMs !== undefined ? { timeout: target.timeoutMs } : {}),
      env: options.env ?? buildCheckpointEnv(),
      ...(options.stdin !== undefined ? { stdin: options.stdin } : {}),
      ...(options.maxBuffer !== undefined ? { maxBuffer: options.maxBuffer } : {}),
      ...(options.terminationBarrier
        ? { terminationBarrier: process.platform === 'win32' ? true : 'wait-for-posix-group' }
        : {}),
      admissionTier: target.admissionTier ?? 'interactive'
    })
    return { exitCode: 0, stdout: result.stdout, stderr: result.stderr }
  } catch (error) {
    if (options.allowNonZeroExit && typeof error === 'object' && error !== null) {
      const code = 'code' in error ? error.code : undefined
      const stdout = 'stdout' in error ? error.stdout : undefined
      const stderr = 'stderr' in error ? error.stderr : undefined
      if (typeof code === 'number' && code > 0) {
        return {
          exitCode: code,
          stdout: typeof stdout === 'string' ? stdout : '',
          stderr: typeof stderr === 'string' ? stderr : ''
        }
      }
    }
    throw error
  }
}

export function quoteGitAlternatePath(value: string): string {
  if (!/["\\\n\r\t:;]/.test(value)) {
    return value
  }
  const escaped = value.replaceAll('\\', '\\\\').replaceAll('"', '\\"')
  return `"${escaped}"`
}

export function buildCheckpointEnv(overrides: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  return { ...process.env, ...PATHSPEC_MODE_RESET_GIT_ENV, ...overrides }
}
