import { describe, expect, it } from 'vitest'
import { buildPluginList } from './plugin-list-projection'
import type { PluginListProjectionContext } from './plugin-list-projection-context'
import type { DiscoveredPlugin } from './plugin-discovery'
import type { PluginLockfile } from '../../../shared/plugins/installation/plugin-install-lockfile'

function projectionContext(discovered: readonly DiscoveredPlugin[]): PluginListProjectionContext {
  return {
    options: {
      getPluginConsents: () => ({}),
      getDisabledPlugins: () => []
    },
    contentPacks: {
      commands: { preview: () => [] },
      vmRecipes: { preview: () => [] }
    },
    getDiscovered: () => discovered,
    activationState: () => 'disabled',
    workerState: () => ({ state: 'inactive', restarts: 0 }),
    activationError: () => null,
    captureLog: () => () => undefined
  }
}

describe('buildPluginList for invalid plugins', () => {
  it('preserves bundled, official, publisher, and readable name for invalid bundled installs with matching pointer', async () => {
    const bundledKey = 'yuzhengyyds.agent-loft-github-vscode-theme'
    const bundledHash = '62dbb2daa109d83f1a8ec3e28990e59b5dbc3ecf1448201dd920af86b3ddaf6a'
    const thirdPartyKey = 'acme.legacy-theme'
    const thirdPartyHash = '1'.repeat(64)
    const discovered: DiscoveredPlugin[] = [
      {
        pluginKey: bundledKey,
        rootDir: `/tmp/${bundledKey}/${bundledHash}`,
        contentHash: bundledHash,
        error:
          'This plugin uses the old plugin API (orca-plugin.json); update it to agent-loft-plugin.json',
        isDev: false
      },
      {
        pluginKey: thirdPartyKey,
        rootDir: `/tmp/${thirdPartyKey}/${thirdPartyHash}`,
        contentHash: thirdPartyHash,
        error:
          'This plugin uses the old plugin API (orca-plugin.json); update it to agent-loft-plugin.json',
        isDev: false
      },
      {
        rootDir: '/tmp/unreadable-dev-folder',
        error: 'missing agent-loft-plugin.json',
        isDev: true
      }
    ]
    const lock: PluginLockfile = {
      version: 1,
      plugins: {
        [bundledKey]: {
          pluginKey: bundledKey,
          version: '1.0.1',
          source: { kind: 'bundled', bundleId: bundledKey },
          resolvedCommit: null,
          contentHash: bundledHash,
          installedAt: 1,
          consentFingerprint: 'sha256-test'
        },
        [thirdPartyKey]: {
          pluginKey: thirdPartyKey,
          version: '0.2.0',
          source: { kind: 'local-path', path: '/tmp/source' },
          resolvedCommit: null,
          contentHash: thirdPartyHash,
          installedAt: 2,
          consentFingerprint: 'sha256-test'
        }
      }
    }

    const list = await buildPluginList(projectionContext(discovered), lock)
    const [bundled, thirdParty, dev] = list

    expect(bundled).toMatchObject({
      pluginKey: bundledKey,
      name: 'Agent Loft Github Vscode Theme',
      publisher: 'yuzhengyyds',
      version: '1.0.1',
      status: 'invalid',
      bundled: true,
      official: true,
      source: { kind: 'bundled' }
    })
    expect(thirdParty).toMatchObject({
      pluginKey: thirdPartyKey,
      name: 'Legacy Theme',
      publisher: 'acme',
      version: '0.2.0',
      status: 'invalid',
      bundled: false,
      official: false,
      source: { kind: 'local-path' }
    })
    expect(dev).toMatchObject({
      pluginKey: 'invalid-development-plugin-3',
      name: 'invalid-development-plugin-3',
      publisher: '',
      status: 'invalid',
      isDev: true,
      bundled: false,
      official: false
    })
  })

  it('keeps bundled removal protection without granting official or verified source on corrupt/mismatched pointers', async () => {
    const corruptKey = 'yuzhengyyds.agent-loft-github-vscode-theme'
    const mismatchKey = 'yuzhengyyds.agent-loft-vscode-default-themes'
    const discovered: DiscoveredPlugin[] = [
      {
        pluginKey: corruptKey,
        rootDir: `/tmp/${corruptKey}`,
        error: 'corrupt current-version pointer',
        isDev: false
      },
      {
        pluginKey: mismatchKey,
        rootDir: `/tmp/${mismatchKey}/${'a'.repeat(64)}`,
        contentHash: 'a'.repeat(64),
        error: 'missing agent-loft-plugin.json',
        isDev: false
      }
    ]
    const lock: PluginLockfile = {
      version: 1,
      plugins: {
        [corruptKey]: {
          pluginKey: corruptKey,
          version: '1.0.2',
          source: { kind: 'bundled', bundleId: corruptKey },
          resolvedCommit: null,
          contentHash: '34c0ce56f8c16c01b52fcb7fc34c4abfd573de95e80300db152179ce83966260',
          installedAt: 1,
          consentFingerprint: 'sha256-test'
        },
        [mismatchKey]: {
          pluginKey: mismatchKey,
          version: '1.0.2',
          source: { kind: 'bundled', bundleId: mismatchKey },
          resolvedCommit: null,
          contentHash: 'f7223ec981c2bb6b103ebc152b12b709f29c43e9cd193e41428f1c645a1dd1fc',
          installedAt: 2,
          consentFingerprint: 'sha256-test'
        }
      }
    }

    const [corrupt, mismatch] = await buildPluginList(projectionContext(discovered), lock)
    for (const entry of [corrupt, mismatch]) {
      expect(entry.status).toBe('invalid')
      expect(entry.bundled).toBe(true)
      expect(entry.official).toBe(false)
      expect(entry.source).toBeUndefined()
      expect(entry.version).toBe('0.0.0')
    }
  })
})
