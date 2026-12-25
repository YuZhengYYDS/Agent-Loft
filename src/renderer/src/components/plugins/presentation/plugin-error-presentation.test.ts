import { describe, expect, it } from 'vitest'
import { invalidPluginErrorMessage, pluginInstallErrorMessage } from './plugin-error-presentation'
import { installedPluginPresentation } from './plugin-status-presentation'
import type { PluginHostListEntry } from '../../../../../shared/plugins/plugin-list-entry'
import zh from '../../../i18n/locales/zh.json'

const OLD_API_PATH =
  '/var/tmp/agent-loft-test/plugins/yuzhengyyds.agent-loft-github-vscode-theme/62dbb2daa109d83f1a8ec3e28990e59b5dbc3ecf1448201dd920af86b3ddaf6a'
const OLD_API_ERROR = `This plugin uses the old plugin API (orca-plugin.json); update it to agent-loft-plugin.json (${OLD_API_PATH}). Rename the file (mv orca-plugin.json agent-loft-plugin.json in that folder) and update the plugin's other old names, then try again.`

function lookupZh(key: string, fallback: string): string {
  const value = key.split('.').reduce<unknown>((cursor, segment) => {
    if (!cursor || typeof cursor !== 'object') {
      return undefined
    }
    return Object.getOwnPropertyDescriptor(cursor, segment)?.value
  }, zh)
  return typeof value === 'string' ? value : fallback
}

describe('pluginInstallErrorMessage', () => {
  it('explains a reserved plugin name instead of a generic git failure', () => {
    const message = pluginInstallErrorMessage(
      new Error('Plugin id "github.x" is reserved for official Agent Loft plugins')
    )
    expect(message).toContain('reserved for official Agent Loft plugins')
    expect(message).not.toContain('Git revision')
  })
})

describe('invalidPluginErrorMessage', () => {
  it('returns localized copy with no path, hash, or shell command for installed old-API plugins', () => {
    const english = invalidPluginErrorMessage(OLD_API_ERROR, true)
    expect(english).toBe(
      "This plugin was built for an older Agent Loft version and can't load. Update or reinstall it."
    )
    expect(english).not.toContain('/var/tmp')
    expect(english).not.toContain('62dbb2da')
    expect(english).not.toContain('mv orca-plugin.json')

    const chinese = invalidPluginErrorMessage(OLD_API_ERROR, true, lookupZh)
    expect(chinese).toBe('此插件专为旧版 Agent Loft 构建，无法加载。请更新或重新安装')
    expect(chinese).not.toContain('orca-plugin.json')
    expect(chinese).not.toContain('62dbb2da')
  })

  it('preserves developer rename guidance for dev plugin folders', () => {
    const message = invalidPluginErrorMessage(OLD_API_ERROR, false)
    expect(message).toContain('This plugin uses the old plugin API (orca-plugin.json)')
    expect(message).toContain('mv orca-plugin.json agent-loft-plugin.json')
  })
})

describe('installedPluginPresentation for invalid plugins', () => {
  function invalidEntry(overrides: Partial<PluginHostListEntry>): PluginHostListEntry {
    return {
      pluginKey: 'yuzhengyyds.agent-loft-github-vscode-theme',
      consentFingerprint: null,
      name: 'Agent Loft Github Vscode Theme',
      version: '1.0.1',
      publisher: 'yuzhengyyds',
      status: 'invalid',
      needsReconsent: false,
      error: OLD_API_ERROR,
      isDev: false,
      official: true,
      bundled: true,
      capabilities: [],
      panels: [],
      customEditors: [],
      newFiles: [],
      commands: [],
      hasWorker: false,
      vmRecipes: [],
      restarts: 0,
      ...overrides
    }
  }

  it('marks invalid bundled plugins non-removable and invalid third-party plugins removable', () => {
    const bundled = installedPluginPresentation(invalidEntry({ bundled: true }), null, false, {
      updatedTo: null,
      needsReview: false
    })
    expect(bundled.kind).toBe('invalid')
    expect(bundled.removable).toBe(false)

    const thirdParty = installedPluginPresentation(
      invalidEntry({
        pluginKey: 'acme.legacy-theme',
        bundled: false,
        official: false
      }),
      null,
      false,
      { updatedTo: null, needsReview: false }
    )
    expect(thirdParty.kind).toBe('invalid')
    expect(thirdParty.removable).toBe(true)
  })
})
