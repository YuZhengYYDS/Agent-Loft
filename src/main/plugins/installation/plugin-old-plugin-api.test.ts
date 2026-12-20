import { mkdir, mkdtemp, readdir, realpath, rename, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { installStagedPluginTree } from './plugin-install-staging'
import { hashPluginTree } from '../artifacts/plugin-content-hash'
import { discoverPlugins, isInvalidDiscoveredPlugin } from '../discovery/plugin-discovery'
import { loadPluginDevFolder } from '../development/plugin-dev-folders'
import { PluginService } from '../plugin-service'
import { parsePluginManifest } from '../../../shared/plugins/manifest/plugin-manifest'
import { LEGACY_PLUGIN_MANIFEST_FILE } from '../../../shared/legacy/orca-persisted-names'

vi.mock('electron', () => ({ app: { getPath: () => tmpdir(), isPackaged: false } }))

const HOST_VERSION = '1.8.0'
const OLD_ENGINES =
  'This plugin uses the old plugin API (engines.orca); update it to engines["agent-loft"]'
const OLD_FILE =
  /This plugin uses the old plugin API \(orca-plugin\.json\); update it to agent-loft-plugin\.json/
const manifest = (engines: Record<string, string>, id = 'sample') => ({
  manifestVersion: 1,
  publisher: 'samples',
  id,
  name: id,
  version: '1.0.0',
  engines,
  pluginApi: 1,
  capabilities: []
})

let root: string
beforeEach(async () => {
  root = await realpath(await mkdtemp(join(tmpdir(), 'loft-old-plugin-api-')))
})
afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

async function folder(dir: string, file: string, engines: Record<string, string>): Promise<string> {
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, file), JSON.stringify(manifest(engines)))
  return dir
}

/** An install as a <=1.7.x release left it: a content-hash directory plus `current`. */
async function installedBefore180(
  pluginsDir: string,
  file: string,
  engines: Record<string, string>
) {
  const pluginDir = join(pluginsDir, 'samples.sample')
  const staging = await folder(join(pluginDir, 'staging'), file, engines)
  const content = await hashPluginTree(staging)
  if (!content.ok) {
    throw new Error(content.error)
  }
  await rename(staging, join(pluginDir, content.hash))
  await writeFile(join(pluginDir, 'current'), content.hash)
}

it('reads only engines["agent-loft"]; an old-only manifest fails and a mixed one uses the new key', () => {
  const current = parsePluginManifest(manifest({ 'agent-loft': '>=1.4.0' }))
  expect(current.ok && current.manifest.engines).toEqual({ 'agent-loft': '>=1.4.0' })
  expect(parsePluginManifest(manifest({ orca: '>=1.4.0' }))).toEqual({
    ok: false,
    error: OLD_ENGINES
  })
  const mixed = parsePluginManifest(manifest({ orca: '>=99.0.0', 'agent-loft': '>=1.4.0' }))
  expect(mixed.ok && mixed.manifest.engines).toEqual({ 'agent-loft': '>=1.4.0' })
  expect(mixed.ok && mixed.warnings).toContain(
    'engines.orca is ignored; Agent Loft reads engines["agent-loft"]'
  )
})

it('lists an installed old-API plugin as invalid with the update message', async () => {
  const pluginsDir = join(root, 'plugins')
  await installedBefore180(pluginsDir, LEGACY_PLUGIN_MANIFEST_FILE, { orca: '>=1.0.0' })
  const enginesOnly = join(root, 'engines-only')
  await installedBefore180(enginesOnly, 'agent-loft-plugin.json', { orca: '>=1.0.0' })
  const [oldFile] = await discoverPlugins({
    pluginsDir,
    devPluginPaths: [],
    hostVersion: HOST_VERSION
  })
  expect(oldFile && isInvalidDiscoveredPlugin(oldFile) && oldFile.error).toMatch(OLD_FILE)
  const [oldEngines] = await discoverPlugins({
    pluginsDir: enginesOnly,
    devPluginPaths: [],
    hostVersion: HOST_VERSION
  })
  expect(oldEngines && isInvalidDiscoveredPlugin(oldEngines) && oldEngines.error).toContain(
    OLD_ENGINES
  )
})

it('refuses an old-API dev folder, even one stored before 1.7.0', async () => {
  const stored = await folder(join(root, 'dev'), LEGACY_PLUGIN_MANIFEST_FILE, { orca: '>=1.0.0' })
  const service = new PluginService({
    userDataPath: root,
    hostVersion: HOST_VERSION,
    isPluginSystemEnabled: () => true,
    getDisabledPlugins: () => [],
    getPluginConsents: () => ({}),
    getDevPluginPaths: () => [stored],
    getLegacyDevPluginPaths: () => [stored]
  })
  const writes = { setDevPluginPaths: () => {}, applyConsent: async () => {} }
  await expect(
    loadPluginDevFolder({ service, writes, path: stored, caller: undefined })
  ).rejects.toThrow(OLD_FILE)
  await service.dispose()
})

it('refuses a new Git source that ships only the old manifest before writing anything', async () => {
  const pluginsDir = join(root, 'plugins')
  await mkdir(pluginsDir)
  const result = await installStagedPluginTree({
    pluginsDir,
    stagingDir: await folder(join(root, 'staging'), LEGACY_PLUGIN_MANIFEST_FILE, {
      orca: '>=1.0.0'
    }),
    hostVersion: HOST_VERSION,
    source: { kind: 'git', url: 'https://example.invalid/legacy.git', ref: '' },
    resolvedCommit: null,
    identity: { publisher: 'samples' }
  })
  expect(result).toMatchObject({ ok: false, error: expect.stringMatching(OLD_FILE) })
  expect(await readdir(pluginsDir)).toEqual([])
})
