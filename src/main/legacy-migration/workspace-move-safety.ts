import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { isAbsolute, join, resolve } from 'node:path'

export type WorkspaceBusyHooks = {
  /** Commands of the other processes that have a file or their folder open under `dir`; null when it cannot be checked. */
  openProcesses?: (dir: string) => string[] | null
}

const GIT_OPERATION_MARKERS = [
  'rebase-merge',
  'rebase-apply',
  'MERGE_HEAD',
  'CHERRY_PICK_HEAD',
  'REVERT_HEAD',
  'BISECT_LOG',
  'sequencer',
  'index.lock'
] as const

/** The worktree's own git folder (`<main>/.git/worktrees/<name>`), from its `.git` file. */
export function worktreeGitDir(worktree: string): string | null {
  try {
    const dotGit = join(worktree, '.git')
    if (statSync(dotGit).isDirectory()) {
      return dotGit
    }
    const match = /^gitdir:\s*(.+?)\s*$/m.exec(readFileSync(dotGit, 'utf8'))
    if (!match) {
      return null
    }
    return isAbsolute(match[1]) ? match[1] : resolve(worktree, match[1])
  } catch {
    return null
  }
}

/** The git operation left half done in the worktree, if any. */
export function gitOperationInProgress(worktree: string): string | null {
  const gitDir = worktreeGitDir(worktree)
  if (!gitDir) {
    return null
  }
  const marker = GIT_OPERATION_MARKERS.find((name) => existsSync(join(gitDir, name)))
  return marker ? `a git operation is in progress (${marker})` : null
}

export function lsofOpenProcesses(dir: string): string[] | null {
  if (process.platform === 'win32') {
    // No lsof here: `git worktree move` itself fails while Windows holds the folder.
    return []
  }
  try {
    // A desktop app's PATH lacks /usr/sbin, where macOS keeps lsof.
    const lsof = ['/usr/sbin/lsof', '/usr/bin/lsof'].find((path) => existsSync(path)) ?? 'lsof'
    const output = execFileSync(lsof, ['-w', '-F', 'pc', '+D', dir], {
      encoding: 'utf8',
      timeout: 60_000,
      maxBuffer: 16 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'ignore']
    })
    return parseLsof(output)
  } catch (error) {
    const failure = error as NodeJS.ErrnoException & { status?: number | null; stdout?: string }
    // lsof exits 1 when nothing matched.
    if (failure.status === 1 && !failure.stdout) {
      return []
    }
    if (failure.status === 1 && typeof failure.stdout === 'string') {
      return parseLsof(failure.stdout)
    }
    return null
  }
}

function parseLsof(output: string): string[] {
  const commands = new Set<string>()
  let pid = ''
  for (const line of output.split('\n')) {
    if (line.startsWith('p')) {
      pid = line.slice(1)
    } else if (line.startsWith('c') && pid !== String(process.pid)) {
      commands.add(line.slice(1))
    }
  }
  return [...commands]
}

/** Why the workspace must not move now, or null when nothing uses it. */
export function workspaceBusyReason(
  worktree: string,
  hooks: WorkspaceBusyHooks = {}
): string | null {
  const git = gitOperationInProgress(worktree)
  if (git) {
    return git
  }
  const open = (hooks.openProcesses ?? lsofOpenProcesses)(worktree)
  if (open === null) {
    return 'could not check whether a process uses it'
  }
  return open.length > 0 ? `in use by ${open.slice(0, 3).join(', ')}` : null
}
