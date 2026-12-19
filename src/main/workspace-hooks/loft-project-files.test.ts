import { execFileSync } from 'node:child_process'
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  rmSync,
  renameSync,
  existsSync
} from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { getDefaultSettings } from '../../shared/orca-profiles/constants'
import { normalizeLoadedWorkspaceDirSetting } from '../persistence/applying-settings/terminal-settings-migrations'
import { getDefaultCreateProjectParent } from '../runtime/repositories/default-create-project-parent'
import { computeWorktreePath } from '../ipc/worktrees/paths/worktree-logic'
import { checkSetup } from '../environment-doctor/environment-doctor-setup'
import { buildKnownOrcaWorkspaceLayouts } from '../../shared/worktree/visibility/ownership'
import { loadHooks, readHooksFileAsync } from './hooks'
import { inspectWorkspaceHooks } from './workspace-hook-inspection'
import { makeHookTestRepo } from './hooks-test-fixtures'
import {
  readCreateSourceSetupHooks,
  type CreateSourceSetupHooksRuntime
} from './create-source-setup-hooks'
import { createPluginFromTemplate } from '../../cli/plugins/authoring/plugin-create'
import { validatePluginTarget } from '../../cli/plugins/authoring/plugin-folder-validation'
import { readPluginManifestText } from '../plugins/artifacts/plugin-manifest-file'
import { enclosingPluginFolder } from '../../cli/plugins/view/plugin-shot-default-dir'

vi.mock('electron', () => ({ app: { getPath: () => tmpdir(), isPackaged: false } }))
let root: string
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'loft-project-'))
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  rmSync(root, { recursive: true, force: true })
})
function git(cwd: string, ...args: string[]) {
  return execFileSync(
    'git',
    [
      '-c',
      'user.name=Fixture',
      '-c',
      'user.email=test@example.invalid',
      '-c',
      'commit.gpgsign=false',
      '-c',
      'core.hooksPath=/dev/null',
      ...args
    ],
    { cwd, encoding: 'utf8' }
  ).trim()
}
it('opens a registered checkout after two starts and creates only future branches under the new root', () => {
  const home = join(root, 'home')
  vi.stubEnv('HOME', home)
  vi.stubEnv('USERPROFILE', home)
  expect(homedir()).toBe(home)
  const defaults = getDefaultSettings(home)
  const parent = getDefaultCreateProjectParent(defaults)
  expect(parent).toBe(join(home, 'agent-loft', 'projects'))
  const repo = join(parent, 'project')
  mkdirSync(repo, { recursive: true })
  git(repo, 'init', '-b', 'main')
  git(repo, 'commit', '--allow-empty', '-m', 'initial')
  const old = join(home, 'orca', 'workspaces')
  const registered = { path: join(old, 'project', 'existing'), branch: 'existing' }
  git(repo, 'worktree', 'add', '-b', registered.branch, registered.path)
  writeFileSync(join(registered.path, 'keep'), 'untouched')
  const profile = join(root, 'profile.json')
  writeFileSync(
    profile,
    JSON.stringify({ settings: { workspaceDir: old, nestWorkspaces: true }, registered })
  )
  for (let start = 0; start < 2; start++) {
    const saved = JSON.parse(readFileSync(profile, 'utf8'))
    const settings = {
      ...defaults,
      ...normalizeLoadedWorkspaceDirSetting(saved.settings, defaults)
    }
    expect(settings.workspaceDir).toBe(join(home, 'agent-loft', 'workspaces'))
    expect(settings.workspaceDirHistory).toEqual([{ path: old, nestWorkspaces: true }])
    expect(buildKnownOrcaWorkspaceLayouts(settings, { path: repo })).toContainEqual({
      path: old,
      nestWorkspaces: true
    })
    expect(saved.registered).toEqual(registered)
    expect(git(saved.registered.path, 'branch', '--show-current')).toBe(registered.branch)
    expect(readFileSync(join(saved.registered.path, 'keep'), 'utf8')).toBe('untouched')
    const branch = `new-${start}`
    const next = computeWorktreePath(branch, repo, settings)
    expect(next).toBe(join(home, 'agent-loft', 'workspaces', 'project', branch))
    git(repo, 'worktree', 'add', '-b', branch, next)
    expect(git(next, 'branch', '--show-current')).toBe(branch)
    writeFileSync(profile, JSON.stringify({ ...saved, settings }))
  }
  for (const custom of [
    `${old}-team`,
    `${old}/custom`,
    join(root, 'other', 'orca', 'workspaces')
  ]) {
    expect(
      normalizeLoadedWorkspaceDirSetting({ workspaceDir: custom }, defaults).workspaceDir
    ).toBe(custom)
    expect(getDefaultCreateProjectParent({ ...defaults, workspaceDir: custom })).toBe(custom)
  }
})
it('ignores orca.yaml on disk, at a git ref and in the doctor, only hinting that it exists', async () => {
  const runSetupScript = vi.fn(async () => ({ code: 0, stdout: '', stderr: '', timedOut: false }))
  const exists = async (path: string) => existsSync(path)
  const doctor = () =>
    checkSetup({ runSetupScript, exists } as unknown as Parameters<typeof checkSetup>[0], {
      root,
      runSetup: true,
      impliesInstall: true,
      checkout: { kind: 'not-checkout' },
      readRepoFile: async (name) =>
        existsSync(join(root, name)) ? readFileSync(join(root, name), 'utf8') : null
    })
  const hint = async () => {
    const result = await inspectWorkspaceHooks({ path: root, kind: 'git' })
    return 'unreadOrcaYaml' in result ? result.unreadOrcaYaml : undefined
  }
  writeFileSync(join(root, 'orca.yaml'), 'scripts:\n  setup: echo legacy\n')
  expect(loadHooks(root)).toBeNull()
  expect((await readHooksFileAsync(root)).exists).toBe(false)
  expect(await hint()).toBe(true)
  expect((await doctor()).map((c) => [c.id, c.status])).toContainEqual([
    'setup.unreadOrcaYaml',
    'warn'
  ])
  expect(runSetupScript).not.toHaveBeenCalled()
  git(root, 'init', '-b', 'main')
  git(root, 'add', '.')
  git(root, 'commit', '-m', 'legacy only')
  const inspect = () =>
    readCreateSourceSetupHooks({
      repo: { ...makeHookTestRepo(), path: root },
      source: { kind: 'branch', ref: 'main' },
      runtime: {} as CreateSourceSetupHooksRuntime,
      gitOptions: {}
    })
  expect(await inspect()).toEqual({ hooks: null })
  writeFileSync(join(root, 'agent-loft.yaml'), 'scripts:\n  setup: echo primary\n')
  git(root, 'add', '.')
  git(root, 'commit', '-m', 'current')
  expect(loadHooks(root)?.scripts.setup).toBe('echo primary')
  expect((await inspect())?.hooks?.scripts.setup).toBe('echo primary')
  const checks = await doctor()
  expect(runSetupScript).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ script: 'echo primary' })
  )
  expect(JSON.stringify(checks)).not.toContain('orca.yaml')
  expect(await hint()).toBeUndefined()
})
it('scaffolds only the new manifest and refuses an orca-plugin.json folder with a rename hint', async () => {
  const dir = join(root, 'panel')
  await createPluginFromTemplate({ dir, template: 'panel', publisher: 'acme' })
  const current = join(dir, 'agent-loft-plugin.json')
  const legacy = join(dir, 'orca-plugin.json')
  expect(existsSync(legacy)).toBe(false)
  expect((await validatePluginTarget(dir)).valid).toBe(true)
  renameSync(current, legacy)
  const hint = /orca-plugin\.json.*Rename it to agent-loft-plugin\.json/
  expect(() => enclosingPluginFolder(join(dir, 'src'))).toThrow(hint)
  await expect(validatePluginTarget(dir)).rejects.toThrow(hint)
  await expect(validatePluginTarget(legacy)).rejects.toThrow(hint)
  expect(await readPluginManifestText(dir)).toBe(readFileSync(legacy, 'utf8'))
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  writeFileSync(current, '{')
  expect(await readPluginManifestText(dir)).toBe('{')
  expect(await validatePluginTarget(dir)).toMatchObject({ file: current, valid: false })
  await expect(validatePluginTarget(legacy)).rejects.toThrow(
    /Validate .*agent-loft-plugin\.json instead/
  )
  expect(warn).toHaveBeenCalledTimes(1)
})
