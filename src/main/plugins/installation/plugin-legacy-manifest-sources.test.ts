import { mkdir, mkdtemp, readdir, realpath, rename, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { installStagedPluginTree } from './plugin-install-staging'
import { hashPluginTree } from '../artifacts/plugin-content-hash'
import { discoverPlugins, isInvalidDiscoveredPlugin } from '../discovery/plugin-discovery'
import { loadPluginDevFolder } from '../development/plugin-dev-folders'
import { PluginService } from '../plugin-service'
import { testPluginManifest } from '../plugin-service.test-fixture'
import { legacyDevPluginPathsAtLoad } from '../../../shared/plugins/development/legacy-dev-plugin-paths'

vi.mock('electron', () => ({ app: { getPath: () => tmpdir(), isPackaged: false } }))

const HOST_VERSION = '1.7.0'
let root: string
beforeEach(async () => {
  root = await realpath(await mkdtemp(join(tmpdir(), 'loft-legacy-source-')))
})
afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

/** A content-only plugin folder whose only manifest is the pre-1.7.0 orca-plugin.json. */
async function legacyFolder(dir: string, id: string): Promise<string> {
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, 'orca-plugin.json'), JSON.stringify(testPluginManifest({ id })))
  return dir
}

/** Lays the folder out as an install made before 1.7.0: a content-hash directory plus `current`. */
async function installedBefore170(pluginsDir: string, id: string): Promise<void> {
  const pluginDir = join(pluginsDir, `samples.${id}`)
  const staging = await legacyFolder(join(pluginDir, 'staging'), id)
  const content = await hashPluginTree(staging)
  if (!content.ok) {
    throw new Error(content.error)
  }
  await rename(staging, join(pluginDir, content.hash))
  await writeFile(join(pluginDir, 'current'), content.hash)
}

it('keeps loading pre-1.7.0 installs and dev folders, and refuses new orca-plugin.json folders', async () => {
  const pluginsDir = join(root, 'plugins')
  await installedBefore170(pluginsDir, 'installed-early')
  const storedEarly = await legacyFolder(join(root, 'dev-early'), 'dev-early')
  // Settings saves a new folder before anything checks it; discovery is where it must be refused.
  const savedLater = await legacyFolder(join(root, 'dev-later'), 'dev-later')
  const settings = legacyDevPluginPathsAtLoad({ devPluginPaths: [storedEarly] })
  expect(
    legacyDevPluginPathsAtLoad({
      legacyDevPluginPaths: settings,
      devPluginPaths: [storedEarly, savedLater]
    })
  ).toEqual([storedEarly])

  const discovered = await discoverPlugins({
    pluginsDir,
    devPluginPaths: [storedEarly, savedLater],
    legacyDevPluginPaths: settings,
    hostVersion: HOST_VERSION
  })
  const byRoot = (dir: string) => discovered.find((plugin) => plugin.rootDir.startsWith(dir))
  const installed = byRoot(join(pluginsDir, 'samples.installed-early'))
  expect(installed && !isInvalidDiscoveredPlugin(installed) && installed.pluginKey).toBe(
    'samples.installed-early'
  )
  const early = byRoot(storedEarly)
  expect(early && !isInvalidDiscoveredPlugin(early) && early.manifest.id).toBe('dev-early')
  expect(byRoot(savedLater)).toMatchObject({
    isDev: true,
    error: expect.stringMatching(
      /dev-later has orca-plugin\.json.*Rename it to agent-loft-plugin\.json/
    )
  })
})

it('dev load refuses a new orca-plugin.json folder before saving and still loads one stored before 1.7.0', async () => {
  const storedEarly = await legacyFolder(join(root, 'dev-early'), 'dev-early')
  const added = await legacyFolder(join(root, 'dev-new'), 'dev-new')
  let devPaths = [storedEarly]
  const service = new PluginService({
    userDataPath: root,
    hostVersion: HOST_VERSION,
    isPluginSystemEnabled: () => true,
    getDisabledPlugins: () => [],
    getPluginConsents: () => ({}),
    getDevPluginPaths: () => devPaths,
    getLegacyDevPluginPaths: () => [storedEarly]
  })
  const writes = {
    setDevPluginPaths: (paths: string[]) => {
      devPaths = paths
    },
    applyConsent: async () => {}
  }
  const load = (path: string) => loadPluginDevFolder({ service, writes, path, caller: undefined })

  await expect(load(added)).rejects.toThrow(/Rename it to agent-loft-plugin\.json/)
  expect(devPaths).toEqual([storedEarly])
  await expect(load(storedEarly)).resolves.toMatchObject({
    path: storedEarly,
    pluginKey: expect.stringMatching(/\.dev-early$/),
    added: false
  })
  await service.dispose()
})

it('refuses a new Git source that ships only orca-plugin.json before writing anything', async () => {
  const pluginsDir = join(root, 'plugins')
  await mkdir(pluginsDir)
  const result = await installStagedPluginTree({
    pluginsDir,
    stagingDir: await legacyFolder(join(root, 'staging'), 'legacy'),
    hostVersion: HOST_VERSION,
    source: { kind: 'git', url: 'https://example.invalid/legacy.git', ref: '' },
    resolvedCommit: null,
    identity: { publisher: 'samples' }
  })
  expect(result).toMatchObject({
    ok: false,
    error: expect.stringMatching(
      /^https:\/\/example\.invalid\/legacy\.git has orca-plugin\.json.*git mv orca-plugin\.json agent-loft-plugin\.json/
    )
  })
  expect(await readdir(pluginsDir)).toEqual([])
})
