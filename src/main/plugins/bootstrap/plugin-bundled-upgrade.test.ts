import { cp, mkdir, mkdtemp, readFile, rm, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import loftBundles from './loft-bundles.json'
import { BUNDLED_PLUGIN_INDEX_FILENAME, bootstrapBundledPlugins } from './plugin-bundled-bootstrap'
import { hashPluginTree } from '../artifacts/plugin-content-hash'
import { PluginContentVerifier } from '../artifacts/plugin-content-integrity'
import { createPluginThemeRegistry } from '../contributions/plugin-theme-registries'
import {
  discoverPlugins,
  getUserPluginsDir,
  isInvalidDiscoveredPlugin
} from '../discovery/plugin-discovery'
import { writePluginCurrentPointer } from '../installation/plugin-current-pointer'
import {
  readPluginLockfile,
  writePluginLockfile
} from '../installation/plugin-install-lockfile-store'

const DEC_18_V101_HASHES = {
  'yuzhengyyds.agent-loft-github-vscode-theme':
    '62dbb2daa109d83f1a8ec3e28990e59b5dbc3ecf1448201dd920af86b3ddaf6a',
  'yuzhengyyds.agent-loft-multipass-recipes':
    '8497fd0177e99cd3fdec4be537c820172a0b59a8c249b84a263cc5420e2ac2f6',
  'yuzhengyyds.agent-loft-vscode-default-themes':
    'e7342a5a544923893c6dd7e53a776d578973569558270f0babc8b7a079f3e3be'
} as const

const REPO_URL = 'https://github.com/YuZhengYYDS/Agent-Loft'
const GITHUB_KEY = 'yuzhengyyds.agent-loft-github-vscode-theme'
const GITHUB_PIN = loftBundles.find((entry) => entry.pluginKey === GITHUB_KEY)!

const tempDirs: string[] = []

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

function parseRecord(raw: string): Record<string, unknown> {
  const parsed: unknown = JSON.parse(raw)
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Expected JSON object')
  }
  return Object.fromEntries(Object.entries(parsed))
}

function readAgentLoftEngineRange(meta: Record<string, unknown>): string {
  const engines = meta.engines
  if (!engines || typeof engines !== 'object') {
    throw new Error('Expected engines object')
  }
  const range: unknown = Object.getOwnPropertyDescriptor(engines, 'agent-loft')?.value
  if (typeof range !== 'string') {
    throw new Error('Expected engines["agent-loft"] string')
  }
  return range
}

async function buildPackagedGithubThemeV102(targetDir: string): Promise<Record<string, unknown>> {
  await cp('resources/plugins/launch/stablyai.orca-github-vscode-theme', targetDir, {
    recursive: true
  })
  const manifestPath = join(targetDir, 'agent-loft-plugin.json')
  const meta = parseRecord(await readFile(manifestPath, 'utf8'))
  const engineRange = readAgentLoftEngineRange(meta)
  const updated: Record<string, unknown> = {
    ...meta,
    id: 'agent-loft-github-vscode-theme',
    name: 'GitHub Themes for Agent Loft',
    version: '1.0.2',
    publisher: 'yuzhengyyds',
    engines: { 'agent-loft': engineRange },
    repository: REPO_URL,
    homepage: REPO_URL,
    license: 'MIT',
    author: { name: 'Agent Loft contributors', url: REPO_URL }
  }
  await writeFile(manifestPath, `${JSON.stringify(updated, null, 2)}\n`, 'utf8')
  let readme = await readFile(join(targetDir, 'README.md'), 'utf8')
  readme = readme
    .replace('for Orca', 'for Agent Loft')
    .replace("Orca's default", "Agent Loft's default")
    .replace(
      '[stablyai/orca-plugins](https://github.com/stablyai/orca-plugins)',
      'the original plugin collection by stablyai'
    )
    .replace('Appearance; its', 'Appearance. Its')
  readme += `\nThis local edition is maintained by [Agent Loft contributors](${REPO_URL}). It is based on the plugin by stablyai distributed with Orca 1.4.312. See [ORCA-LICENSE](ORCA-LICENSE) for the original MIT notice.\n`
  await writeFile(join(targetDir, 'README.md'), readme, 'utf8')
  await cp('packaging/ORCA-LICENSE', join(targetDir, 'ORCA-LICENSE'))
  return updated
}

describe('bundled plugin in-place upgrade from Dec 18 v1.0.1 bundles', () => {
  it('pins all three shipped Dec 18 v1.0.1 legacy hashes in loft-bundles.json', () => {
    for (const [pluginKey, hash] of Object.entries(DEC_18_V101_HASHES)) {
      const pin = loftBundles.find((entry) => entry.pluginKey === pluginKey)
      expect(pin?.previousHashes).toContain(hash)
    }
  })

  it('upgrades an intact Dec 18 v1.0.1 orca-plugin.json install to v1.0.2 and keeps modified copies untouched', async () => {
    const stage = await mkdtemp(join(tmpdir(), 'loft-bundled-upgrade-'))
    tempDirs.push(stage)
    const bundleRoot = join(stage, 'launch')
    const bundleDir = join(bundleRoot, GITHUB_KEY)
    const meta102 = await buildPackagedGithubThemeV102(bundleDir)
    const hashed102 = await hashPluginTree(bundleDir)
    expect(hashed102.ok && hashed102.hash).toBe(GITHUB_PIN.contentHash)
    await writeFile(
      join(bundleRoot, BUNDLED_PLUGIN_INDEX_FILENAME),
      JSON.stringify({
        version: 1,
        plugins: [{ pluginKey: GITHUB_KEY, path: GITHUB_KEY, contentHash: GITHUB_PIN.contentHash }]
      })
    )

    // Seed an intact Dec 18 v1.0.1 edition (orca-plugin.json + engines.orca, legacy hash domain).
    const v101Dir = join(stage, 'v101-seed')
    await cp(bundleDir, v101Dir, { recursive: true })
    await unlink(join(v101Dir, 'agent-loft-plugin.json'))
    const meta101 = {
      ...meta102,
      version: '1.0.1',
      engines: { orca: readAgentLoftEngineRange(meta102) }
    }
    await writeFile(join(v101Dir, 'orca-plugin.json'), `${JSON.stringify(meta101, null, 2)}\n`)
    const hashed101 = await hashPluginTree(v101Dir, { legacyDomain: true })
    expect(hashed101.ok && hashed101.hash).toBe(DEC_18_V101_HASHES[GITHUB_KEY])

    const seedProfile = async (profileName: string, mutateReadme: boolean): Promise<string> => {
      const userDataPath = join(stage, profileName)
      const pluginsDir = getUserPluginsDir(userDataPath)
      const hash = DEC_18_V101_HASHES[GITHUB_KEY]
      const installDir = join(pluginsDir, GITHUB_KEY, hash)
      await mkdir(installDir, { recursive: true })
      await cp(v101Dir, installDir, { recursive: true })
      if (mutateReadme) {
        await writeFile(join(installDir, 'README.md'), 'user local edits', 'utf8')
      }
      await writePluginCurrentPointer(join(pluginsDir, GITHUB_KEY), hash)
      await writePluginLockfile(pluginsDir, {
        version: 1,
        plugins: {
          [GITHUB_KEY]: {
            pluginKey: GITHUB_KEY,
            version: '1.0.1',
            source: { kind: 'bundled', bundleId: GITHUB_KEY },
            resolvedCommit: null,
            contentHash: hash,
            installedAt: 1,
            consentFingerprint: 'sha256-old'
          }
        }
      })
      return userDataPath
    }

    const intactProfile = await seedProfile('intact-profile', false)
    const upgraded = await bootstrapBundledPlugins({
      root: bundleRoot,
      userDataPath: intactProfile,
      hostVersion: '1.8.0'
    })
    expect(upgraded.errors).toEqual([])
    expect(upgraded.installed).toEqual([GITHUB_KEY])
    const intactLock = await readPluginLockfile(getUserPluginsDir(intactProfile))
    expect(intactLock.plugins[GITHUB_KEY]?.contentHash).toBe(GITHUB_PIN.contentHash)
    const discovered = await discoverPlugins({
      pluginsDir: getUserPluginsDir(intactProfile),
      devPluginPaths: [],
      hostVersion: '1.8.0'
    })
    expect(discovered).toHaveLength(1)
    expect(isInvalidDiscoveredPlugin(discovered[0]!)).toBe(false)
    expect(!isInvalidDiscoveredPlugin(discovered[0]!) && discovered[0]!.official).toBe(true)

    const themeRegistry = createPluginThemeRegistry(new PluginContentVerifier())
    await themeRegistry.reconcile(discovered, () => true)
    expect(themeRegistry.list().length).toBeGreaterThan(0)
    expect(themeRegistry.list().every((theme) => theme.official === true)).toBe(true)

    // A dev copy of the same plugin tree must not inherit official trust.
    const devDiscovered = await discoverPlugins({
      pluginsDir: join(stage, 'empty-plugins'),
      devPluginPaths: [bundleDir],
      hostVersion: '1.8.0'
    })
    expect(devDiscovered).toHaveLength(1)
    expect(!isInvalidDiscoveredPlugin(devDiscovered[0]!) && devDiscovered[0]!.official).toBe(false)
    await themeRegistry.reconcile(devDiscovered, () => true)
    expect(themeRegistry.list().every((theme) => theme.official === false)).toBe(true)

    // A locally modified v1.0.1 install must never be overwritten.
    const modifiedProfile = await seedProfile('modified-profile', true)
    const kept = await bootstrapBundledPlugins({
      root: bundleRoot,
      userDataPath: modifiedProfile,
      hostVersion: '1.8.0'
    })
    expect(kept.installed).toEqual([])
    const modifiedLock = await readPluginLockfile(getUserPluginsDir(modifiedProfile))
    expect(modifiedLock.plugins[GITHUB_KEY]?.contentHash).toBe(DEC_18_V101_HASHES[GITHUB_KEY])
  })
})
