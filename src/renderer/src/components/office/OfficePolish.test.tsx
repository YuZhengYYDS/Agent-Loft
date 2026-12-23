// @vitest-environment happy-dom
import { act, cleanup, render, renderHook, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Toaster, toast } from 'sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { publishBotGroups } from '@/lib/bot-group-catalog-snapshot'
import { publishBots } from '@/lib/bot-catalog-snapshot'
import { useAppStore } from '@/store'
import { makeFolderWorkspace } from '@/store/folder-workspaces/folder-workspace.test-fixture'
import { mascotAvatar } from '../../../../shared/bot-avatar'
import type { Bot } from '../../../../shared/bot-types'
import type { BotGroup } from '../../../../shared/bots/bot-group'
import { botGroupItemSource } from '../../../../shared/bots/bot-group-items-scope'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../shared/execution-host/execution-host'
import type { TowerBridge } from '../../../../shared/tower/tower-bridge-types'
import {
  TOWER_SCHEMA_VERSION,
  type TowerMemberRecord,
  type TowerState
} from '../../../../shared/tower/tower-state-contract'
import { applyTowerIntent, emptyTowerState } from '../../../../shared/tower/tower-state-reducer'
import { folderWorkspaceKey } from '../../../../shared/workspace/identity/workspace-scope'
import { openCreatedBotGroup } from '@/components/bots/bot-create-open'
import { useBotPaletteSource } from '@/components/bots/bot-palette-source'
import { NativeChatComposerWorkspace } from '@/components/native-chat/composer/controls/NativeChatComposerWorkspace'
import { OfficeChatHeader } from './OfficeChatHeader'

const openBotGroupSpy = vi.fn()

vi.mock('@/lib/bot-group-catalog', () => ({
  openBotGroup: (...args: unknown[]) => openBotGroupSpy(...args)
}))

let currentTowerState: TowerState | null = null
const towerListeners = new Set<(state: TowerState) => void>()

function createRealReducerTowerBridge(): TowerBridge {
  let seq = 0
  return {
    getState: async () => currentTowerState!,
    apply: async (intent) => {
      const out = applyTowerIntent(currentTowerState!, intent, {
        now: 1000 + ++seq,
        newId: () => `gen-${seq}`
      })
      if (out.changed) {
        currentTowerState = out.state
        towerListeners.forEach((listener) => listener(currentTowerState!))
      }
      return out
    },
    onChanged: (listener) => {
      towerListeners.add(listener)
      return () => towerListeners.delete(listener)
    },
    onCollabEvent: () => () => {}
  }
}

function makeBot(id: string, name: string): Bot {
  return {
    id,
    name,
    hostId: LOCAL_EXECUTION_HOST_ID,
    folder: id,
    folderWorkspaceId: `fw-${id}`,
    agent: 'claude',
    avatar: mascotAvatar('A1'),
    paused: false,
    notifications: { needsPermission: true, taskComplete: true, couldNotFinish: true },
    members: [],
    slack: null,
    linear: null,
    github: null,
    chatSessionId: `chat-${id}`,
    createdAt: 1,
    updatedAt: 1
  }
}

function makeBotMember(
  memberId: string,
  employeeNo: number,
  botId: string,
  name: string,
  presence: TowerMemberRecord['presence'] = 'active'
): TowerMemberRecord {
  return {
    memberId,
    employeeNo,
    source: { kind: 'bot', hostId: LOCAL_EXECUTION_HOST_ID, botId },
    presence,
    seat: presence === 'active' ? { floor: 1, seat: 0 } : null,
    lastSeat: null,
    joinedAt: employeeNo,
    lastKnownName: name,
    roleOverride: null,
    profile: null
  }
}

const managedOfficeGroup: BotGroup = {
  id: 'group-office',
  name: 'Office HQ',
  hostId: LOCAL_EXECUTION_HOST_ID,
  revision: 2,
  folder: 'group-office',
  folderWorkspaceId: 'fw-group-office',
  createdAt: 1,
  members: [
    { botId: 'fable', sessionId: 'sess-fable' },
    { botId: 'sage', sessionId: 'sess-sage' }
  ],
  replyMode: { kind: 'bot', botId: 'fable' },
  managedBy: 'office'
}

const ordinaryNamedOfficeGroup: BotGroup = {
  ...managedOfficeGroup,
  id: 'group-plain-office',
  name: 'Office HQ',
  folder: 'group-plain-office',
  folderWorkspaceId: 'fw-group-plain-office',
  members: [{ botId: 'fable', sessionId: 'sess-plain-fable' }],
  managedBy: undefined
}

describe('Office polish items 1-3', () => {
  const initialStoreState = useAppStore.getState()

  beforeEach(() => {
    openBotGroupSpy.mockReset()
    currentTowerState = null
    towerListeners.clear()
    toast.dismiss()
    useAppStore.setState({
      settings: initialStoreState.settings
        ? { ...initialStoreState.settings, botsEnabled: true }
        : initialStoreState.settings
    })
    publishBots([makeBot('fable', 'Fable 5.2'), makeBot('sage', 'Sage')])
    publishBotGroups([managedOfficeGroup, ordinaryNamedOfficeGroup], 'local')
    vi.stubGlobal('api', {
      tower: createRealReducerTowerBridge(),
      runtime: {
        call: vi.fn(() => Promise.resolve({ ok: true, result: { bots: [], groups: [] } }))
      }
    })
  })

  afterEach(() => {
    cleanup()
    toast.dismiss()
    useAppStore.setState(initialStoreState, true)
    publishBotGroups([], 'local')
    publishBots([])
    vi.unstubAllGlobals()
  })

  it('localizes composer folder chip and aria-label for managed Office group without altering ordinary groups', () => {
    const officeHome = makeFolderWorkspace({
      id: managedOfficeGroup.folderWorkspaceId,
      name: 'Office HQ',
      folderPath: '/sample/office-home'
    })
    const plainHome = makeFolderWorkspace({
      id: ordinaryNamedOfficeGroup.folderWorkspaceId,
      name: 'Office HQ',
      folderPath: '/sample/plain-home'
    })
    const officeKey = folderWorkspaceKey(officeHome.id)
    const plainKey = folderWorkspaceKey(plainHome.id)

    useAppStore.setState({
      folderWorkspaces: [officeHome, plainHome],
      unifiedTabsByWorktree: {
        [officeKey]: [
          {
            id: 'tab-office',
            entityId: managedOfficeGroup.id,
            contentType: 'room',
            worktreeId: officeKey,
            groupId: 'root',
            executionHostId: 'local',
            label: 'Office',
            customLabel: null,
            color: null,
            sortOrder: 0,
            createdAt: 1
          }
        ],
        [plainKey]: [
          {
            id: 'tab-plain',
            entityId: ordinaryNamedOfficeGroup.id,
            contentType: 'room',
            worktreeId: plainKey,
            groupId: 'root',
            executionHostId: 'local',
            label: 'Office HQ',
            customLabel: null,
            color: null,
            sortOrder: 0,
            createdAt: 1
          }
        ]
      }
    })

    const officeView = render(
      <TooltipProvider>
        <NativeChatComposerWorkspace
          terminalTabId="tab-office"
          structuredTransport={{ worktreeId: officeKey, runtimeEnvironmentId: null }}
        />
      </TooltipProvider>
    )
    expect(screen.getByRole('button', { name: 'Copy Office' }).textContent).toBe('Office')
    expect(screen.queryByText('Office HQ')).toBeNull()
    officeView.unmount()

    render(
      <TooltipProvider>
        <NativeChatComposerWorkspace
          terminalTabId="tab-plain"
          structuredTransport={{ worktreeId: plainKey, runtimeEnvironmentId: null }}
        />
      </TooltipProvider>
    )
    expect(screen.getByRole('button', { name: 'Copy Office HQ' }).textContent).toBe('Office HQ')
  })

  it('localizes Cmd-J palette, bot-create-open toast, and cross-group item source for managed Office group only', async () => {
    const officeHome = makeFolderWorkspace({
      id: managedOfficeGroup.folderWorkspaceId,
      name: 'Office HQ',
      folderPath: '/sample/office-home'
    })
    const plainHome = makeFolderWorkspace({
      id: ordinaryNamedOfficeGroup.folderWorkspaceId,
      name: 'Office HQ',
      folderPath: '/sample/plain-home'
    })
    useAppStore.setState({ folderWorkspaces: [officeHome, plainHome] })

    const { result } = renderHook(() => useBotPaletteSource({ query: '', visible: true }))
    const officeResult = result.current?.results.find(
      (item) => item.id === `group:local/${managedOfficeGroup.id}`
    )
    const plainResult = result.current?.results.find(
      (item) => item.id === `group:local/${ordinaryNamedOfficeGroup.id}`
    )
    expect(officeResult?.title).toBe('Office')
    expect(plainResult?.title).toBe('Office HQ')

    // bot-create-open uses localized Office name in its error toast.
    openBotGroupSpy.mockRejectedValueOnce(new Error('offline'))
    const toastErrorSpy = vi.spyOn(toast, 'error')
    openCreatedBotGroup(managedOfficeGroup)
    await waitFor(() => {
      expect(toastErrorSpy).toHaveBeenCalledWith(
        'Created “Office”, but couldn’t open it.',
        expect.anything()
      )
    })
    toastErrorSpy.mockRestore()

    // bot-group-items-scope uses labels.office for managed Office group, keeping ordinary groups unchanged.
    const labels = {
      home: 'Home Chat',
      chatFallback: 'Chat',
      botSettings: 'Bot settings',
      office: '办公室'
    }
    expect(
      botGroupItemSource(
        { chat: { kind: 'chat', id: 'sess-fable', title: null }, madeBy: null },
        [managedOfficeGroup, ordinaryNamedOfficeGroup],
        labels
      )
    ).toBe('办公室')
    expect(
      botGroupItemSource(
        { chat: { kind: 'chat', id: 'sess-plain-fable', title: null }, madeBy: null },
        [managedOfficeGroup, ordinaryNamedOfficeGroup],
        labels
      )
    ).toBe('Office HQ')
  })

  it('returns unknown-member when set-commander targets a removed member, shows specific toast and closes confirm dialog', async () => {
    const env = {
      now: 100,
      newId: (() => {
        let i = 0
        return () => `m-${++i}`
      })()
    }
    let state = applyTowerIntent(
      emptyTowerState(),
      { type: 'add-bot', requestId: 'a1', hostId: 'local', botId: 'fable', name: 'Fable 5.2' },
      env
    ).state
    state = applyTowerIntent(
      state,
      { type: 'add-bot', requestId: 'a2', hostId: 'local', botId: 'sage', name: 'Sage' },
      env
    ).state
    state = applyTowerIntent(state, { type: 'remove', requestId: 'r1', memberId: 'm-2' }, env).state
    const failed = applyTowerIntent(
      state,
      { type: 'set-commander', requestId: 'c1', memberId: 'm-2' },
      env
    )
    expect(failed.error).toBe('unknown-member')

    // End-to-end confirm dialog flow in OfficeChatHeader when target is removed while dialog is open.
    const user = userEvent.setup()
    const bots = [makeBot('fable', 'Fable 5.2'), makeBot('sage', 'Sage')]
    currentTowerState = {
      schemaVersion: TOWER_SCHEMA_VERSION,
      revision: 1,
      nextEmployeeNo: 3,
      commanderMemberId: 'm-fable',
      commanderSince: 1,
      commanderChosenByOwner: true,
      members: [
        makeBotMember('m-fable', 1, 'fable', 'Fable 5.2'),
        makeBotMember('m-sage', 2, 'sage', 'Sage')
      ],
      acceptedRequests: [],
      listingReadAt: {}
    }

    render(
      <TooltipProvider>
        <Toaster />
        <OfficeChatHeader group={managedOfficeGroup} bots={bots} />
      </TooltipProvider>
    )

    await waitFor(() => {
      expect(document.querySelector('[data-office-member-face="sage"]')).toBeTruthy()
    })
    await user.click(document.querySelector<HTMLElement>('[data-office-member-face="sage"]')!)
    await user.click(screen.getByRole('menuitem', { name: 'Set as commander' }))
    expect(screen.getByText('Set Sage as commander?')).toBeTruthy()

    // Remove Sage while the confirm dialog is still open.
    await act(async () => {
      await window.api.tower?.apply({ type: 'remove', requestId: 'rm-sage', memberId: 'm-sage' })
    })

    await user.click(screen.getByRole('button', { name: 'Confirm' }))
    await waitFor(() => {
      expect(screen.queryByText('Set Sage as commander?')).toBeNull()
    })
    expect(await screen.findByText('That person is no longer in the office.')).toBeTruthy()
    expect(screen.queryByText('Could not complete the request. Please try again.')).toBeNull()
  })

  it('shows localized tooltip reason on disabled Set as commander for a removed bot face and allows reply line wrapping', async () => {
    const user = userEvent.setup()
    const bots = [makeBot('fable', 'Fable 5.2'), makeBot('sage', 'Sage')]
    currentTowerState = {
      schemaVersion: TOWER_SCHEMA_VERSION,
      revision: 1,
      nextEmployeeNo: 3,
      commanderMemberId: 'm-fable',
      commanderSince: 1,
      commanderChosenByOwner: true,
      members: [
        makeBotMember('m-fable', 1, 'fable', 'Fable 5.2'),
        makeBotMember('m-sage', 2, 'sage', 'Sage', 'removed')
      ],
      acceptedRequests: [],
      listingReadAt: {}
    }

    render(
      <TooltipProvider delayDuration={0}>
        <OfficeChatHeader group={managedOfficeGroup} bots={bots} />
      </TooltipProvider>
    )

    // Reply line wraps cleanly instead of truncating with ellipsis.
    const replyLine = document.querySelector<HTMLElement>('[data-office-reply-line]')!
    expect(replyLine.className).not.toContain('truncate')
    expect(replyLine.className).toContain('break-words')

    // Removed Bot face still present in group record has disabled Set as commander with localized tooltip.
    await waitFor(() => {
      expect(document.querySelector('[data-office-member-face="sage"]')).toBeTruthy()
    })
    await user.click(document.querySelector<HTMLElement>('[data-office-member-face="sage"]')!)
    const disabledItem = document.querySelector<HTMLElement>(
      '[data-office-set-commander-disabled]'
    )!
    expect(disabledItem.getAttribute('aria-disabled')).toBe('true')
    await user.hover(disabledItem.parentElement!)
    await waitFor(() => {
      expect(screen.getAllByText('That person is no longer in the office.').length).toBeGreaterThan(
        0
      )
    })
  })
})
