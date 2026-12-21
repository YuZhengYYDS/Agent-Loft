import { execFileSync } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import SyncDatabase from '../sqlite/sync-database'
import { createProfileStateTablesSql } from '../persistence/profile-state/database/profile-state-database-schema'
import { hashProfileStatePayload } from '../persistence/profile-state/documents/profile-state-document-validation'
import { withMovedWorkspacePaths } from '../persistence/loading-store/profile-loading/loaded-workspace-moves'
import { readWorkspaceMoveJournal } from './workspace-move-journal'
import { rewriteMovedPaths } from './workspace-move-paths'
import { WORKSPACE_MOVE_STEP, type WorkspaceMoveContext } from './workspace-move-step'

const dirs: string[] = []
afterEach(() => {
  for (const dir of dirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true })
  }
})

const git = (cwd: string, ...args: string[]): string =>
  execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8' })

type Fixture = { home: string; root: string; main: string; oldRoot: string; newRoot: string }

function fixture(): Fixture {
  const home = realpathSync(mkdtempSync(join(tmpdir(), 'loft-workspace-move-')))
  dirs.push(home)
  const root = join(home, 'userData')
  const main = join(home, 'code', 'app')
  mkdirSync(root, { recursive: true })
  mkdirSync(main, { recursive: true })
  git(main, 'init', '-q', '-b', 'main')
  git(
    main,
    '-c',
    'user.name=t',
    '-c',
    'user.email=t@example.com',
    'commit',
    '-q',
    '--allow-empty',
    '-m',
    'init'
  )
  const oldRoot = join(home, 'orca', 'workspaces')
  for (const name of ['idle', 'busy']) {
    mkdirSync(join(oldRoot, 'app'), { recursive: true })
    git(main, 'worktree', 'add', '-q', '-b', name, join(oldRoot, 'app', name))
  }
  const db = new SyncDatabase(join(root, 'profile-state.db'))
  db.exec(createProfileStateTablesSql())
  const payload = JSON.stringify([{ id: 'repo1', path: main, kind: 'git' }])
  db.prepare('INSERT INTO profile_state_documents VALUES (?, ?, 1, 1, 1, ?)').run(
    'repos',
    payload,
    hashProfileStatePayload(payload)
  )
  db.close()
  return { home, root, main, oldRoot, newRoot: join(home, 'agent-loft', 'workspaces') }
}

function run(f: Fixture, busy: string[] = []) {
  const context: WorkspaceMoveContext = {
    root: f.root,
    log: () => {},
    workspaceHomeDir: f.home,
    workspaceMoveHooks: {
      openProcesses: (dir) => (busy.includes(dir) ? ['node'] : [])
    }
  }
  return WORKSPACE_MOVE_STEP.run(context)
}

const worktrees = (f: Fixture): string[] =>
  git(f.main, 'worktree', 'list', '--porcelain')
    .split('\n')
    .filter((line) => line.startsWith('worktree '))
    .map((line) => line.slice(9))

describe('1.8.0/workspace-folders', () => {
  it('moves an idle workspace, defers a busy one, and moves it once released', () => {
    const f = fixture()
    const busy = join(f.oldRoot, 'app', 'busy')
    expect(run(f, [busy])).toMatchObject({ status: 'deferred' })
    expect(existsSync(join(f.newRoot, 'app', 'idle', '.git'))).toBe(true)
    expect(existsSync(join(f.oldRoot, 'app', 'idle'))).toBe(false)
    expect(existsSync(busy)).toBe(true)
    expect(worktrees(f)).toContain(join(f.newRoot, 'app', 'idle'))
    expect(readWorkspaceMoveJournal(f.root).waiting).toEqual([
      { path: busy, reason: 'in use by node' }
    ])
    git(join(f.newRoot, 'app', 'idle'), 'status', '--short')

    expect(run(f)).toEqual({ status: 'done' })
    expect(worktrees(f)).toContain(join(f.newRoot, 'app', 'busy'))
    expect(readWorkspaceMoveJournal(f.root).waiting).toEqual([])
  })

  it('does not move a workspace with a rebase in progress', () => {
    const f = fixture()
    const gitDir = git(join(f.oldRoot, 'app', 'busy'), 'rev-parse', '--git-dir').trim()
    mkdirSync(join(gitDir, 'rebase-merge'))
    expect(run(f)).toMatchObject({ status: 'deferred' })
    expect(existsSync(join(f.oldRoot, 'app', 'busy'))).toBe(true)
    expect(existsSync(join(f.newRoot, 'app', 'idle'))).toBe(true)
  })

  it('finishes a move that crashed between the rename and the git update', () => {
    const f = fixture()
    const from = join(f.oldRoot, 'app', 'idle')
    const to = join(f.newRoot, 'app', 'idle')
    mkdirSync(join(f.newRoot, 'app'), { recursive: true })
    execFileSync('mv', [from, to])
    writeFileSync(
      join(f.root, 'agent-loft-workspace-moves.json'),
      JSON.stringify({
        version: 1,
        moves: [{ from, to, mainRepo: f.main, state: 'planned' }],
        waiting: [],
        skipped: []
      })
    )
    expect(run(f)).toEqual({ status: 'done' })
    expect(worktrees(f)).toContain(to)
    git(to, 'status', '--short')
    expect(readWorkspaceMoveJournal(f.root).moves.map((move) => move.state)).toEqual([
      'moved',
      'moved'
    ])
  })

  it('leaves a workspace whose new folder already exists and deletes nothing', () => {
    const f = fixture()
    const taken = join(f.newRoot, 'app', 'idle')
    mkdirSync(taken, { recursive: true })
    writeFileSync(join(taken, 'mine.txt'), 'keep')
    expect(run(f)).toEqual({ status: 'done' })
    expect(readFileSync(join(taken, 'mine.txt'), 'utf8')).toBe('keep')
    expect(existsSync(join(f.oldRoot, 'app', 'idle', '.git'))).toBe(true)
    expect(readWorkspaceMoveJournal(f.root).skipped[0].path).toBe(join(f.oldRoot, 'app', 'idle'))
  })

  it('moves nothing the profile does not track and is safe to run twice', () => {
    const f = fixture()
    const stray = join(f.oldRoot, 'notes')
    mkdirSync(stray, { recursive: true })
    writeFileSync(join(stray, 'todo.txt'), 'mine')
    expect(run(f)).toEqual({ status: 'done' })
    const first = worktrees(f)
    expect(run(f)).toEqual({ status: 'done' })
    expect(worktrees(f)).toEqual(first)
    expect(readFileSync(join(stray, 'todo.txt'), 'utf8')).toBe('mine')
    expect(existsSync(f.oldRoot)).toBe(true)
  })

  it('rewrites saved records to the new path, keys and ids included', () => {
    const f = fixture()
    run(f)
    const from = join(f.oldRoot, 'app', 'idle')
    const to = join(f.newRoot, 'app', 'idle')
    const loaded = {
      repos: [{ id: 'repo1', path: f.main }],
      worktreeMeta: { [`repo1::${from}`]: { path: from } },
      sessions: [{ id: `repo1::${from}@@abc`, cwd: `${from}/src` }],
      sibling: `${from}-2`
    }
    const runtime = { dataFile: join(f.root, 'agent-loft-data.json'), loadNeedsSave: false }
    const next = withMovedWorkspacePaths(loaded, runtime)
    expect(runtime.loadNeedsSave).toBe(true)
    expect(next).toEqual({
      repos: [{ id: 'repo1', path: f.main }],
      worktreeMeta: { [`repo1::${to}`]: { path: to } },
      sessions: [{ id: `repo1::${to}@@abc`, cwd: `${to}/src` }],
      sibling: `${from}-2`
    })
  })
})

describe('a home reached through a symlink', () => {
  it('rewrites records that name the workspace by the path git reports', () => {
    const f = fixture()
    const alias = join(tmpdir(), `loft-workspace-alias-${process.pid}`)
    symlinkSync(f.home, alias)
    dirs.push(alias)
    const context: WorkspaceMoveContext = {
      root: f.root,
      log: () => {},
      workspaceHomeDir: alias,
      workspaceMoveHooks: { openProcesses: () => [] }
    }
    expect(WORKSPACE_MOVE_STEP.run(context)).toEqual({ status: 'done' })
    const next = withMovedWorkspacePaths(
      {
        cwd: join(f.oldRoot, 'app', 'idle'),
        aliased: join(alias, 'orca', 'workspaces', 'app', 'idle')
      },
      { dataFile: join(f.root, 'agent-loft-data.json'), loadNeedsSave: false }
    )
    expect(next).toEqual({
      cwd: join(f.newRoot, 'app', 'idle'),
      aliased: join(alias, 'agent-loft', 'workspaces', 'app', 'idle')
    })
  })
})

describe('rewriteMovedPaths', () => {
  it('replaces whole paths only', () => {
    const moves = [{ from: '/h/orca/workspaces/a/x', to: '/h/agent-loft/workspaces/a/x' }]
    expect(
      rewriteMovedPaths(['/h/orca/workspaces/a/x/y', '/h/orca/workspaces/a/x2'], moves)
    ).toEqual(['/h/agent-loft/workspaces/a/x/y', '/h/orca/workspaces/a/x2'])
  })
})
