import { describe, expect, it } from 'vitest'
import { pluginDisplayText } from './plugin-display-text'
import en from '../../renderer/src/i18n/locales/en.json'
import zh from '../../renderer/src/i18n/locales/zh.json'
import enRuntimeRequired from '../../renderer/src/i18n/en-runtime-required.json'

function lookup(catalog: unknown) {
  return (key: string, fallback: string): string => {
    const value = key.split('.').reduce<unknown>((cursor, segment) => {
      if (!cursor || typeof cursor !== 'object') {
        return undefined
      }
      return Object.getOwnPropertyDescriptor(cursor, segment)?.value
    }, catalog)
    return typeof value === 'string' ? value : fallback
  }
}

describe('pluginDisplayText bundled plugin localization', () => {
  const packagedTitles = [
    ['GitHub Themes for Agent Loft', '适用于 Agent Loft 的 GitHub 主题'],
    ['VS Code Default Themes for Agent Loft', '适用于 Agent Loft 的 VS Code 默认主题'],
    ['Multipass VM Recipes for Agent Loft', '适用于 Agent Loft 的 Multipass 虚拟机配方']
  ] as const

  const packagedDescriptions = [
    [
      "GitHub's own VS Code themes: Light Default, Dark Default, Dark Dimmed and the high-contrast variants.",
      'GitHub 官方的 VS Code 主题：Light Default、Dark Default、Dark Dimmed 以及高对比度版本'
    ],
    [
      "Unofficial ports of VS Code's default color themes: Dark Modern, Light Modern, Dark+ and Light+.",
      'VS Code 默认配色主题的非官方移植版：Dark Modern、Light Modern、Dark+ 和 Light+'
    ],
    [
      'A reviewed starter lifecycle for disposable Multipass workspaces.',
      '一套经过审核的入门生命周期，适用于一次性的 Multipass 工作区'
    ]
  ] as const

  it('resolves non-empty localized Chinese titles and descriptions for all packaged bundled plugins', () => {
    const zhT = lookup(zh)
    for (const [english, expectedZh] of [...packagedTitles, ...packagedDescriptions]) {
      expect(pluginDisplayText(english, true, zhT)).toBe(expectedZh)
    }
  })

  it('ships matching FNV-1a entries in en.json and en-runtime-required.json', () => {
    const enT = lookup(en)
    const runtimeT = lookup(enRuntimeRequired)
    for (const [english] of [...packagedTitles, ...packagedDescriptions]) {
      expect(pluginDisplayText(english, true, enT)).toBe(english)
      expect(pluginDisplayText(english, true, runtimeT)).toBe(english)
    }
  })
})
