import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, realpathSync, statSync } from 'node:fs'
import { dirname, join, relative, sep } from 'node:path'
import { getDefaultWorkspaceDir, legacyWorkspaceDir } from '../../shared/loft-profiles/constants'
import SyncDatabase from '../sqlite/sync-database'
import { PROFILE_STATE_DATABASE_FILE } from './property-keys-step'
import {
  legacyHolderDeferral,
  profileDataFolders,
  type ProfileMigrationContext
} from './profile-file-steps'
import type { MigrationStep, MigrationStepResult } from './migration-runner'
import {
  readWorkspaceMoveJournal,
  writeWorkspaceMoveJournal,
  movedWorkspaces,
  type JournaledMove,
  type WorkspaceMoveJournal,
  type WorkspaceMoveNotice
} from './workspace-move-journal'
import { workspaceBusyReason, type WorkspaceBusyHooks } from './workspace-move-safety'
import { rewriteWorkspaceStores } from './workspace-move-stores'

export type WorkspaceMoveHooks = WorkspaceBusyHooks & {
  git?: (cwd: string, args: string[]) => string
}

export type WorkspaceMoveContext = ProfileMigrationContext

type Candidate = { mainRepo: string; from: string; to: string; realFrom: string }

function defaultGit(cwd: string, args: string[]): string {
  return execFileSync('git', ['-C', cwd, ...args], {
    encoding: 'utf8',
    timeout: 120_000,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0' }
  })
}

function errorText(error: unknown): string {
  const failure = error as { stderr?: unknown; message?: unknown }
  const text =
    typeof failure.stderr === 'string' && failure.stderr ? failure.stderr : failure.message
  return String(text ?? error)
    .trim()
    .split('\n')[0]
}

/** Local git repositories the profile tracks: only their worktrees are Agent Loft's to move. */
function profileRepoPaths(folders: readonly string[]): string[] {
  const paths = new Set<string>()
  for (const dir of folders) {
    const file = join(dir, PROFILE_STATE_DATABASE_FILE)
    if (!existsSync(file)) {
      continue
    }
    const db = new SyncDatabase(file, { timeout: 5000 })
    try {
      const row = db
        .prepare("SELECT payload FROM profile_state_documents WHERE domain = 'repos'")
        .get() as { payload?: string } | undefined
      const repos = row?.payload ? JSON.parse(row.payload) : []
      for (const repo of Array.isArray(repos) ? repos : []) {
        if (
          typeof repo?.path === 'string' &&
          repo.kind !== 'folder' &&
          !repo.connectionId &&
          !repo.path.startsWith('\\\\')
        ) {
          paths.add(repo.path)
        }
      }
    } catch {
      // A profile without the table has no repos to move for.
    } finally {
      db.close()
    }
  }
  return [...paths]
}

function sameDevice(a: string, b: string): boolean {
  return statSync(a).dev === statSync(b).dev
}

function nearestExisting(path: string): string {
  let current = path
  while (!existsSync(current) && dirname(current) !== current) {
    current = dirname(current)
  }
  return current
}

type Plan = { move: Candidate; wait?: string; skip?: string }

/** Worktrees of tracked repos that sit under the old workspace root. */
function discover(
  repoPaths: readonly string[],
  oldRoot: string,
  newRoot: string,
  git: NonNullable<WorkspaceMoveHooks['git']>,
  log: (message: string) => void
): Candidate[] {
  let realOld: string
  try {
    realOld = realpathSync(oldRoot)
  } catch {
    return []
  }
  const found = new Map<string, Candidate>()
  for (const repo of repoPaths) {
    let listing: string
    try {
      listing = git(repo, ['worktree', 'list', '--porcelain'])
    } catch (error) {
      log(`could not list worktrees of ${repo}: ${errorText(error)}`)
      continue
    }
    const paths = listing
      .split('\n')
      .filter((line) => line.startsWith('worktree '))
      .map((line) => line.slice('worktree '.length))
    for (const path of paths.slice(1)) {
      let real: string
      try {
        real = realpathSync(path)
      } catch {
        continue
      }
      const rel = relative(realOld, real)
      if (!rel || rel.startsWith('..') || rel.includes(`..${sep}`) || rel.startsWith(sep)) {
        continue
      }
      const from = join(oldRoot, rel)
      found.set(from, { mainRepo: repo, from, to: join(newRoot, rel), realFrom: real })
    }
  }
  return [...found.values()]
}

function upsert(journal: WorkspaceMoveJournal, entry: JournaledMove): void {
  const index = journal.moves.findIndex((move) => move.from === entry.from)
  if (index === -1) {
    journal.moves.push(entry)
  } else {
    journal.moves[index] = entry
  }
}

function dropEntry(journal: WorkspaceMoveJournal, from: string): void {
  journal.moves = journal.moves.filter((move) => move.from !== from)
}

function finishPlanned(
  journal: WorkspaceMoveJournal,
  git: NonNullable<WorkspaceMoveHooks['git']>,
  log: (message: string) => void
): void {
  for (const move of journal.moves.slice()) {
    if (move.state !== 'planned') {
      continue
    }
    const fromExists = existsSync(move.from)
    const toExists = existsSync(move.to)
    if (!fromExists && toExists) {
      // Crashed after the folder moved: git still points at the old place.
      try {
        git(move.mainRepo, ['worktree', 'repair', move.to])
      } catch (error) {
        log(`git worktree repair ${move.to} failed: ${errorText(error)}`)
      }
      upsert(journal, { ...move, state: 'moved' })
      log(`finished the interrupted move of ${move.from}`)
    } else if (fromExists && !toExists) {
      dropEntry(journal, move.from)
    } else if (fromExists && toExists) {
      // Both exist: nothing is removed; the normal pass reports the existing target.
      dropEntry(journal, move.from)
    } else {
      dropEntry(journal, move.from)
    }
  }
}

function planOne(
  candidate: Candidate,
  git: NonNullable<WorkspaceMoveHooks['git']>,
  hooks: WorkspaceMoveHooks
): Plan {
  const { from, to, mainRepo } = candidate
  if (existsSync(to)) {
    return { move: candidate, skip: `${to} already exists` }
  }
  if (!existsSync(mainRepo)) {
    return { move: candidate, skip: 'its repository is missing' }
  }
  try {
    const destination = nearestExisting(dirname(to))
    if (!sameDevice(from, destination) || !sameDevice(mainRepo, destination)) {
      return { move: candidate, skip: 'it is on another disk than the new folder' }
    }
  } catch (error) {
    return { move: candidate, wait: `could not compare disks: ${errorText(error)}` }
  }
  try {
    const locked = git(mainRepo, ['worktree', 'list', '--porcelain'])
      .split('\n\n')
      .some((block) => block.includes(`worktree ${from}`) && /^locked/m.test(block))
    if (locked) {
      return { move: candidate, skip: 'it is locked with git worktree lock' }
    }
  } catch {}
  const busy = workspaceBusyReason(from, hooks)
  return busy ? { move: candidate, wait: busy } : { move: candidate }
}

function moveWorkspaceFolders(context: WorkspaceMoveContext): MigrationStepResult {
  const home = context.workspaceHomeDir
  if (!home) {
    return { status: 'deferred', reason: 'only the desktop app moves workspace folders' }
  }
  const holder = legacyHolderDeferral(context)
  if (holder) {
    return holder
  }
  const hooks = context.workspaceMoveHooks ?? {}
  const git = hooks.git ?? defaultGit
  const log = context.log
  const oldRoot = legacyWorkspaceDir(home)
  const newRoot = getDefaultWorkspaceDir(home)
  const folders = profileDataFolders(context.root)
  const journal = readWorkspaceMoveJournal(context.root)

  finishPlanned(journal, git, log)

  const waiting: WorkspaceMoveNotice[] = []
  const skipped: WorkspaceMoveNotice[] = []
  const done = new Set(journal.moves.map((move) => move.from))
  if (existsSync(oldRoot)) {
    const candidates = discover(profileRepoPaths(folders), oldRoot, newRoot, git, log).filter(
      (candidate) => !done.has(candidate.from)
    )
    for (const candidate of candidates) {
      const plan = planOne(candidate, git, hooks)
      if (plan.skip) {
        skipped.push({ path: candidate.from, reason: plan.skip })
        log(`left ${candidate.from}: ${plan.skip}`)
        continue
      }
      if (plan.wait) {
        waiting.push({ path: candidate.from, reason: plan.wait })
        log(`waiting to move ${candidate.from}: ${plan.wait}`)
        continue
      }
      try {
        upsert(journal, { ...candidate, state: 'planned' })
        writeWorkspaceMoveJournal(context.root, journal)
        mkdirSync(dirname(candidate.to), { recursive: true })
        git(candidate.mainRepo, ['worktree', 'move', candidate.from, candidate.to])
        upsert(journal, { ...candidate, state: 'moved' })
        writeWorkspaceMoveJournal(context.root, journal)
        log(`moved ${candidate.from} to ${candidate.to}`)
      } catch (error) {
        const reason = errorText(error)
        if (existsSync(candidate.from) && !existsSync(candidate.to)) {
          dropEntry(journal, candidate.from)
          waiting.push({ path: candidate.from, reason: `could not move it: ${reason}` })
        } else {
          // The folder moved before the failure: the journal keeps `planned`; the next start finishes it.
          log(`move of ${candidate.from} was interrupted: ${reason}`)
          waiting.push({ path: candidate.from, reason: `finishing the move: ${reason}` })
        }
        log(`could not move ${candidate.from}: ${reason}`)
      }
    }
  }
  const changed =
    JSON.stringify([journal.waiting, journal.skipped]) !== JSON.stringify([waiting, skipped])
  journal.waiting = waiting
  journal.skipped = skipped
  if (changed || journal.moves.length > 0) {
    writeWorkspaceMoveJournal(context.root, journal)
  }

  rewriteWorkspaceStores(folders, movedWorkspaces(journal), log)

  return waiting.length > 0
    ? {
        status: 'deferred',
        reason: `${waiting.length} workspace(s) are in use; they move on a later start`
      }
    : { status: 'done' }
}

export const WORKSPACE_MOVE_STEP: MigrationStep<WorkspaceMoveContext> = {
  id: '1.8.0/workspace-folders',
  run: moveWorkspaceFolders
}
