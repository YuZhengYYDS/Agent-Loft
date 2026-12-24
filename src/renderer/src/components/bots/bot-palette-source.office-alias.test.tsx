// @vitest-environment happy-dom
import { cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { i18n } from '@/i18n/i18n'
import deLocale from '@/i18n/locales/de.json'
import zhLocale from '@/i18n/locales/zh.json'
import { publishBots } from '@/lib/bot-catalog-snapshot'
import { publishBotGroups } from '@/lib/bot-group-catalog-snapshot'
import { botGroupSearchAliases } from '@/lib/bot-group-room-label'
import { useAppStore } from '@/store'
import { makeFolderWorkspace } from '@/store/folder-workspaces/folder-workspace.test-fixture'
import { mascotAvatar } from '../../../../shared/bot-avatar'
import type { Bot } from '../../../../shared/bot-types'
import type { BotGroup } from '../../../../shared/bots/bot-group'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../shared/execution-host/execution-host'
import { useBotPaletteSource } from './bot-palette-source'

const bot: Bot = {
  id: 'fable',
  name: 'Fable 5.2',
  hostId: LOCAL_EXECUTION_HOST_ID,
  folder: 'fable',
  folderWorkspaceId: 'fw-fable',
  agent: 'claude',
  avatar: mascotAvatar('A1'),
  paused: false,
  notifications: { needsPermission: true, taskComplete: true, couldNotFinish: true },
  members: [],
  slack: null,
  linear: null,
  github: null,
  chatSessionId: 'chat-fable',
  createdAt: 1,
  updatedAt: 1
}

const managedOffice: BotGroup = {
  id: 'group-office',
  name: 'Office',
  hostId: LOCAL_EXECUTION_HOST_ID,
  revision: 1,
  folder: 'group-office',
  folderWorkspaceId: 'fw-group-office',
  createdAt: 1,
  members: [{ botId: 'fable', sessionId: 'sess-fable' }],
  replyMode: { kind: 'bot', botId: 'fable' },
  managedBy: 'office'
}

const ordinaryLocalizedNamedGroup: BotGroup = {
  ...managedOffice,
  id: 'group-plain-bgs',
  name: '办公室',
  folder: 'group-plain-bgs',
  folderWorkspaceId: 'fw-group-plain-bgs',
  managedBy: undefined
}

describe('Cmd-J Office localized + canonical alias search', () => {
  const initialStore = useAppStore.getState()

  beforeEach(() => {
    useAppStore.setState({
      settings: initialStore.settings
        ? { ...initialStore.settings, botsEnabled: true }
        : initialStore.settings,
      folderWorkspaces: [
        makeFolderWorkspace({
          id: bot.folderWorkspaceId,
          name: bot.name,
          folderPath: '/sample/fable'
        }),
        makeFolderWorkspace({
          id: managedOffice.folderWorkspaceId,
          name: managedOffice.name,
          folderPath: '/sample/office'
        }),
        makeFolderWorkspace({
          id: ordinaryLocalizedNamedGroup.folderWorkspaceId,
          name: ordinaryLocalizedNamedGroup.name,
          folderPath: '/sample/plain-bgs'
        })
      ]
    })
    if (!i18n.hasResourceBundle('zh', 'translation')) {
      i18n.addResourceBundle('zh', 'translation', zhLocale, true, true)
    }
    if (!i18n.hasResourceBundle('de', 'translation')) {
      i18n.addResourceBundle('de', 'translation', deLocale, true, true)
    }
    publishBots([bot])
    publishBotGroups([managedOffice, ordinaryLocalizedNamedGroup], 'local')
    vi.stubGlobal('api', {
      runtime: {
        call: vi.fn(() => Promise.resolve({ ok: true, result: { bots: [], groups: [] } }))
      }
    })
  })

  afterEach(async () => {
    cleanup()
    await i18n.changeLanguage('en')
    useAppStore.setState(initialStore, true)
    publishBotGroups([], 'local')
    publishBots([])
    vi.unstubAllGlobals()
  })

  it('adds Office alias only for managedBy === office when localized display name differs', () => {
    expect(botGroupSearchAliases(managedOffice, '办公室')).toEqual(['Office'])
    expect(botGroupSearchAliases(managedOffice, 'Büro')).toEqual(['Office'])
    expect(botGroupSearchAliases(managedOffice, 'Office')).toEqual([])
    expect(botGroupSearchAliases(ordinaryLocalizedNamedGroup, '办公室')).toEqual([])
  })

  it('finds the managed Office group by both localized name and "Office" in zh and de without matching ordinary groups by name', async () => {
    for (const [lang, localized] of [
      ['zh', '办公室'],
      ['de', 'Büro']
    ] as const) {
      await i18n.changeLanguage(lang)

      const byLocalized = renderHook(() => useBotPaletteSource({ query: localized, visible: true }))
      const localizedHit = byLocalized.result.current?.results.find(
        (item) => item.id === `group:local/${managedOffice.id}`
      )
      expect(localizedHit?.title).toBe(localized)
      byLocalized.unmount()

      const byEnglish = renderHook(() => useBotPaletteSource({ query: 'Office', visible: true }))
      const englishIds = byEnglish.result.current?.results.map((item) => item.id) ?? []
      expect(englishIds).toContain(`group:local/${managedOffice.id}`)
      expect(englishIds).not.toContain(`group:local/${ordinaryLocalizedNamedGroup.id}`)
      const englishHit = byEnglish.result.current?.results.find(
        (item) => item.id === `group:local/${managedOffice.id}`
      )
      expect(englishHit?.title).toBe(localized)
      byEnglish.unmount()
    }
  })
})
