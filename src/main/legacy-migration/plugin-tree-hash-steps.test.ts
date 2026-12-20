import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { fingerprintPluginConsent } from '../../shared/plugins/approval/plugin-consent-fingerprint'
import { parsePluginConsentMoves } from '../../shared/plugins/approval/plugin-consent-moves'
import { hashPluginTree } from '../plugins/artifacts/plugin-content-hash'
import { testPluginManifest } from '../plugins/plugin-service.test-fixture'
import { readPluginLockfile } from '../plugins/installation/plugin-install-lockfile-store'
import { discoverPlugins } from '../plugins/discovery/plugin-discovery'
import { rehashInstalledPlugins } from './plugin-tree-hash-steps'

let root: string
const pluginsDir = (): string => join(root, 'plugins')
const read = (path: string): unknown => JSON.parse(readFileSync(path, 'utf8'))
// A worker binds its approval to the exact bytes, so the consent fingerprint names the hash.
const manifest = testPluginManifest({ id: 'worker', main: 'main.js' })
const key = 'samples.worker'

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'plugin-tree-hash-'))
})
afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})

/** What 1.7.x left: a folder named by the old-domain hash, its pointer, provenance and lock entry. */
async function seed171Install(): Promise<{ legacy: string; current: string }> {
  const tree = join(root, 'source')
  mkdirSync(tree)
  writeFileSync(join(tree, 'agent-loft-plugin.json'), JSON.stringify(manifest))
  writeFileSync(join(tree, 'main.js'), 'export function activate() {}\n')
  const legacy = await hashPluginTree(tree, { legacyDomain: true })
  const current = await hashPluginTree(tree)
  if (!legacy.ok || !current.ok) {
    throw new Error('hash failed')
  }
  const dir = join(pluginsDir(), key)
  mkdirSync(join(dir, '.install-provenance'), { recursive: true })
  rmSync(join(dir, legacy.hash), { recursive: true, force: true })
  writeFileSync(join(dir, 'current'), legacy.hash)
  const entry = {
    pluginKey: key,
    version: '1.0.0',
    source: { kind: 'local-path', path: tree },
    resolvedCommit: null,
    contentHash: legacy.hash,
    capabilityHash: fingerprintPluginConsent(manifest, legacy.hash),
    installedAt: 1
  }
  mkdirSync(join(dir, legacy.hash))
  for (const name of ['agent-loft-plugin.json', 'main.js']) {
    writeFileSync(join(dir, legacy.hash, name), readFileSync(join(tree, name)))
  }
  writeFileSync(
    join(dir, '.install-provenance', `${legacy.hash}.json`),
    JSON.stringify({
      version: 1,
      entry: { ...entry, capabilityHash: undefined, consentFingerprint: entry.capabilityHash }
    })
  )
  writeFileSync(
    join(pluginsDir(), 'plugins.lock.json'),
    JSON.stringify({ version: 1, plugins: { [key]: entry } })
  )
  return { legacy: legacy.hash, current: current.hash }
}

it('moves a 1.7.x install, its lock entry and its approval to the new hash, even after a crash', async () => {
  const { legacy, current } = await seed171Install()
  const dir = join(pluginsDir(), key)
  // The first run dies right after the pointer moved; the next start finishes it.
  let crashed = false
  const crashingWrite = (path: string, text: string): void => {
    writeFileSync(path, text)
    if (path === join(dir, 'current') && !crashed) {
      crashed = true
      throw new Error('crash')
    }
  }
  expect(() => rehashInstalledPlugins(root, () => {}, crashingWrite)).toThrow()
  expect(readFileSync(join(dir, 'current'), 'utf8')).toBe(current)
  expect(rehashInstalledPlugins(root, () => {})).toEqual([key])

  expect(existsSync(join(dir, legacy))).toBe(false)
  expect(existsSync(join(dir, '.install-provenance', `${legacy}.json`))).toBe(false)
  const fingerprint = fingerprintPluginConsent(manifest, current)
  const lock = await readPluginLockfile(pluginsDir(), { persistRecovery: false })
  expect(lock.plugins[key]).toMatchObject({ contentHash: current, consentFingerprint: fingerprint })
  const moves = parsePluginConsentMoves(
    read(join(pluginsDir(), 'agent-loft-plugin-consent-moves.json'))
  )
  expect(moves).toEqual({
    [key]: { from: fingerprintPluginConsent(manifest, legacy), to: fingerprint }
  })
  const [plugin] = await discoverPlugins({
    pluginsDir: pluginsDir(),
    devPluginPaths: [],
    hostVersion: '1.8.0'
  })
  expect(plugin).toMatchObject({ contentHash: current, consentFingerprint: fingerprint })

  // Done: a further run changes nothing.
  expect(rehashInstalledPlugins(root, () => {})).toEqual([])
})

it('leaves an install whose files no longer match its 1.7.x hash', async () => {
  const { legacy } = await seed171Install()
  const dir = join(pluginsDir(), key)
  writeFileSync(join(dir, legacy, 'main.js'), 'edited\n')
  const log: string[] = []
  expect(rehashInstalledPlugins(root, (message) => log.push(message))).toEqual([])
  expect(readFileSync(join(dir, 'current'), 'utf8')).toBe(legacy)
  expect(log).toEqual([`left ${key}/${legacy} as is: its files no longer match its hash`])
})
