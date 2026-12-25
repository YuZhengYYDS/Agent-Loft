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
  it('preserves bundled, official, publisher, and readable name for invalid bundled installs', async () => {
    const bundledKey = 'yuzhengyyds.agent-loft-github-vscode-theme'
    const thirdPartyKey = 'acme.legacy-theme'
    const discovered: DiscoveredPlugin[] = [
      {
        pluginKey: bundledKey,
        rootDir: `/tmp/${bundledKey}/62dbb2da`,
        error:
          'This plugin uses the old plugin API (orca-plugin.json); update it to agent-loft-plugin.json',
        isDev: false
      },
      {
        pluginKey: thirdPartyKey,
        rootDir: `/tmp/${thirdPartyKey}/11111111`,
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
          contentHash: '62dbb2daa109d83f1a8ec3e28990e59b5dbc3ecf1448201dd920af86b3ddaf6a',
          installedAt: 1,
          consentFingerprint: 'sha256-test'
        },
        [thirdPartyKey]: {
          pluginKey: thirdPartyKey,
          version: '0.2.0',
          source: { kind: 'local-path', path: '/tmp/source' },
          resolvedCommit: null,
          contentHash: '1'.repeat(64),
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
      official: true
    })
    expect(thirdParty).toMatchObject({
      pluginKey: thirdPartyKey,
      name: 'Legacy Theme',
      publisher: 'acme',
      version: '0.2.0',
      status: 'invalid',
      bundled: false,
      official: false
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
})
