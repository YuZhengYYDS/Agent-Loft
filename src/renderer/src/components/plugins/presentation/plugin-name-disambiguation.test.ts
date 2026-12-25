import { describe, expect, it } from 'vitest'
import { disambiguatedContentPluginNames } from './plugin-name-disambiguation'
import { pluginAuthor } from './plugin-author'
import { pluginListEntryFromInstalled } from '../list/plugin-list-entries'
import type { PluginHostListEntry } from '../../../../../shared/plugins/plugin-list-entry'
import zh from '../../../i18n/locales/zh.json'

function strictZhTranslate(
  key: string,
  _fallback: string,
  values?: Record<string, unknown>
): string {
  const value = key.split('.').reduce<unknown>((cursor, segment) => {
    if (!cursor || typeof cursor !== 'object') {
      return undefined
    }
    return Object.getOwnPropertyDescriptor(cursor, segment)?.value
  }, zh)
  if (typeof value !== 'string') {
    throw new Error(`missing zh translation key: ${key}`)
  }
  return values
    ? value.replace(/\{\{(\w+)\}\}/g, (_, token: string) => String(values[token] ?? ''))
    : value
}

function installedEntry(overrides: Partial<PluginHostListEntry>): PluginHostListEntry {
  return {
    pluginKey: 'yuzhengyyds.agent-loft-github-vscode-theme',
    consentFingerprint: null,
    name: 'GitHub Themes for Agent Loft',
    version: '1.0.2',
    publisher: 'yuzhengyyds',
    status: 'idle',
    needsReconsent: false,
    isDev: false,
    official: true,
    bundled: true,
    capabilities: [],
    panels: [],
    commands: [],
    hasWorker: false,
    restarts: 0,
    ...overrides
  }
}

describe('disambiguatedContentPluginNames trust boundary', () => {
  it('localizes Chinese group headers for host-verified bundled themes and refuses untrusted plugins with the same name', () => {
    const names = disambiguatedContentPluginNames(
      [
        {
          pluginKey: 'yuzhengyyds.agent-loft-github-vscode-theme',
          pluginName: 'GitHub Themes for Agent Loft',
          official: true
        },
        {
          pluginKey: 'yuzhengyyds.agent-loft-vscode-default-themes',
          pluginName: 'VS Code Default Themes for Agent Loft',
          official: true
        },
        {
          pluginKey: 'yuzhengyyds.untrusted-third-party-theme',
          pluginName: 'GitHub Themes for Agent Loft',
          official: false
        },
        {
          pluginKey: 'acme.github-themes',
          pluginName: 'GitHub Themes for Agent Loft',
          official: false
        }
      ],
      strictZhTranslate
    )

    expect(names.get('yuzhengyyds.agent-loft-github-vscode-theme')).toBe(
      '适用于 Agent Loft 的 GitHub 主题'
    )
    expect(names.get('yuzhengyyds.agent-loft-vscode-default-themes')).toBe(
      '适用于 Agent Loft 的 VS Code 默认主题'
    )
    // Untrusted plugins sharing the English title must never be translated as official,
    // and clashing non-official entries keep their English title (with publisher disambiguation).
    expect(names.get('yuzhengyyds.untrusted-third-party-theme')).toBe(
      'GitHub Themes for Agent Loft（yuzhengyyds）'
    )
    expect(names.get('acme.github-themes')).toBe('GitHub Themes for Agent Loft（acme）')
  })

  it('does not treat arbitrary yuzhengyyds plugins as official when official metadata is absent', () => {
    const names = disambiguatedContentPluginNames(
      [
        {
          pluginKey: 'yuzhengyyds.unverified-plugin',
          pluginName: 'GitHub Themes for Agent Loft'
        }
      ],
      strictZhTranslate
    )
    expect(names.get('yuzhengyyds.unverified-plugin')).toBe('GitHub Themes for Agent Loft')
  })
})

describe('pluginAuthor bundled provenance', () => {
  it('marks intact bundled plugins as bundled provenance rather than unknown', () => {
    const entry = pluginListEntryFromInstalled(
      installedEntry({
        status: 'invalid',
        error: 'This plugin uses the old plugin API (orca-plugin.json)',
        source: {
          kind: 'bundled',
          reference: 'bundled:yuzhengyyds.agent-loft-github-vscode-theme',
          resolvedCommit: null,
          contentHash: '62dbb2daa109d83f1a8ec3e28990e59b5dbc3ecf1448201dd920af86b3ddaf6a'
        }
      })
    )
    expect(pluginAuthor(entry)).toEqual({
      publisher: 'yuzhengyyds',
      catalog: null,
      provenance: 'bundled'
    })
  })

  it('keeps unknown provenance when a corrupt pointer omits verified source (and official is false)', () => {
    const entry = pluginListEntryFromInstalled(
      installedEntry({
        status: 'invalid',
        official: false,
        bundled: true,
        source: undefined
      })
    )
    expect(entry.official).toBe(false)
    expect(pluginAuthor(entry)).toEqual({
      publisher: 'yuzhengyyds',
      catalog: null,
      provenance: 'unknown'
    })
  })
})
