import { mkdtempSync, mkdirSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { installStagedPluginTree } from './plugin-install-staging'
import { loadPluginDevFolder, type PluginDevFolderService } from '../development/plugin-dev-folders'

vi.mock('electron', () => ({ app: { getPath: () => tmpdir(), isPackaged: false } }))

let root: string
beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'loft-legacy-source-')))
})
afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})

function legacyFolder(name: string): string {
  const dir = join(root, name)
  mkdirSync(dir)
  writeFileSync(join(dir, 'orca-plugin.json'), '{"name":"legacy","publisher":"acme"}')
  return dir
}

it('refuses a new Git source that ships only orca-plugin.json before writing anything', async () => {
  const pluginsDir = join(root, 'plugins')
  mkdirSync(pluginsDir)
  const result = await installStagedPluginTree({
    pluginsDir,
    stagingDir: legacyFolder('staging'),
    hostVersion: '1.7.0',
    source: { kind: 'git', url: 'https://example.invalid/legacy.git', ref: '' },
    resolvedCommit: null,
    identity: { publisher: 'acme' }
  })
  expect(result).toMatchObject({
    ok: false,
    error: expect.stringMatching(
      /^https:\/\/example\.invalid\/legacy\.git has orca-plugin\.json.*git mv orca-plugin\.json agent-loft-plugin\.json/
    )
  })
  expect(readdirSync(pluginsDir)).toEqual([])
})

it('refuses a new orca-plugin.json dev folder but keeps loading one added before 1.7.0', async () => {
  const added = legacyFolder('added-earlier')
  const setDevPluginPaths = vi.fn()
  const refresh = vi.fn(async () => {})
  const load = (path: string) =>
    loadPluginDevFolder({
      service: {
        options: { isPluginSystemEnabled: () => true, getDevPluginPaths: () => [added] },
        refresh,
        getDiscovered: () => []
      } as unknown as PluginDevFolderService,
      writes: { setDevPluginPaths, applyConsent: vi.fn() },
      path,
      caller: undefined
    })
  await expect(load(legacyFolder('new'))).rejects.toThrow(/Rename it to agent-loft-plugin\.json/)
  expect(setDevPluginPaths).not.toHaveBeenCalled()
  expect(refresh).not.toHaveBeenCalled()
  await expect(load(added)).rejects.toThrow(/did not load: no plugin found/)
  expect(refresh).toHaveBeenCalledTimes(1)
  expect(setDevPluginPaths).not.toHaveBeenCalled()
})
