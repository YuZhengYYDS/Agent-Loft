// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  closePixelOffice,
  usePixelOfficeDialogState
} from '@/components/loft/pixel-office-dialog-state'
import { TooltipProvider } from '@/components/ui/tooltip'
import { mascotAvatar } from '../../../../shared/bot-avatar'
import type { Bot } from '../../../../shared/bot-types'
import type { BotGroup } from '../../../../shared/bots/bot-group'
import {
  LOCAL_EXECUTION_HOST_ID,
  toRuntimeExecutionHostId
} from '../../../../shared/execution-host/execution-host'
import type { TowerBridge } from '../../../../shared/tower/tower-bridge-types'
import {
  TOWER_SCHEMA_VERSION,
  type TowerIntent,
  type TowerMemberRecord,
  type TowerState
} from '../../../../shared/tower/tower-state-contract'
import { OfficeChatHeader } from './OfficeChatHeader'

let currentTowerState: TowerState | null = null
const towerListeners = new Set<(state: TowerState) => void>()
const appliedIntents: TowerIntent[] = []
const groupRpcSpy = vi.fn()

vi.mock('@/lib/bot-group-rpc', () => ({
  callBotGroupRpc: (...args: unknown[]) => groupRpcSpy(...args)
}))

function createMockTowerBridge(): TowerBridge {
  return {
    getState: async () => currentTowerState!,
    apply: async (intent) => {
      appliedIntents.push(intent)
      if (intent.type === 'set-commander' && currentTowerState) {
        currentTowerState = {
          ...currentTowerState,
          revision: currentTowerState.revision + 1,
          commanderMemberId: intent.memberId,
          commanderChosenByOwner: true
        }
        towerListeners.forEach((listener) => listener(currentTowerState!))
        return {
          state: currentTowerState,
          changed: true,
          memberId: intent.memberId,
          addedFloor: false,
          error: null
        }
      }
      return {
        state: currentTowerState!,
        changed: false,
        memberId: null,
        addedFloor: false,
        error: null
      }
    },
    onChanged: (listener) => {
      towerListeners.add(listener)
      return () => towerListeners.delete(listener)
    },
    onCollabEvent: () => () => {}
  }
}

function makeBot(id: string, name: string, hostId: Bot['hostId'] = LOCAL_EXECUTION_HOST_ID): Bot {
  return {
    id,
    name,
    hostId,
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
  hostId: string = LOCAL_EXECUTION_HOST_ID
): TowerMemberRecord {
  return {
    memberId,
    employeeNo,
    source: { kind: 'bot', hostId, botId },
    presence: 'active',
    seat: { floor: 1, seat: 0 },
    lastSeat: null,
    joinedAt: employeeNo,
    lastKnownName: name,
    roleOverride: null,
    profile: null
  }
}

function makeSessionMember(memberId: string, employeeNo: number, name: string): TowerMemberRecord {
  return {
    memberId,
    employeeNo,
    source: {
      kind: 'session',
      hostId: LOCAL_EXECUTION_HOST_ID,
      worktreeId: 'wt-1',
      agent: 'codex',
      sessionKeys: ['k1']
    },
    presence: 'active',
    seat: { floor: 1, seat: 1 },
    lastSeat: null,
    joinedAt: employeeNo,
    lastKnownName: name,
    roleOverride: null,
    profile: { name, avatar: null, avatarColor: null, avatarOutfit: null }
  }
}

function makeOfficeGroup(botIds: readonly string[], replyBotId: string | null): BotGroup {
  return {
    id: 'group-office',
    name: 'Office HQ',
    hostId: LOCAL_EXECUTION_HOST_ID,
    revision: 3,
    folder: 'group-office',
    folderWorkspaceId: 'fw-group-office',
    createdAt: 1,
    members: botIds.map((botId) => ({ botId, sessionId: `sess-${botId}` })),
    replyMode: replyBotId ? { kind: 'bot', botId: replyBotId } : { kind: 'mentions' },
    managedBy: 'office'
  }
}

function DialogStateProbe(): React.JSX.Element {
  const { open, request } = usePixelOfficeDialogState()
  return (
    <span data-testid="pixel-office-probe">
      {open ? `open:${request?.memberId ?? ''}` : 'closed'}
    </span>
  )
}

describe('OfficeChatHeader', () => {
  beforeEach(() => {
    currentTowerState = null
    towerListeners.clear()
    appliedIntents.length = 0
    groupRpcSpy.mockClear()
    closePixelOffice()
    vi.stubGlobal('api', { tower: createMockTowerBridge() })
  })

  afterEach(() => {
    cleanup()
    closePixelOffice()
    vi.unstubAllGlobals()
  })

  it('shows localized Office title (not stored group.name), people count, Open Pixel Office button, commander first/marked, and per-face Set as commander flow', async () => {
    const user = userEvent.setup()
    const bots = [makeBot('sage', 'Sage'), makeBot('fable', 'Fable 5.2'), makeBot('nova', 'Nova')]
    currentTowerState = {
      schemaVersion: TOWER_SCHEMA_VERSION,
      revision: 1,
      nextEmployeeNo: 4,
      commanderMemberId: 'm-fable',
      commanderSince: 1,
      commanderChosenByOwner: false,
      members: [
        makeBotMember('m-sage', 1, 'sage', 'Sage'),
        makeBotMember('m-fable', 2, 'fable', 'Fable 5.2'),
        makeBotMember('m-nova', 3, 'nova', 'Nova')
      ],
      acceptedRequests: [],
      listingReadAt: {}
    }
    const group = makeOfficeGroup(['sage', 'fable', 'nova'], 'fable')

    render(
      <TooltipProvider>
        <DialogStateProbe />
        <OfficeChatHeader group={group} bots={bots} />
      </TooltipProvider>
    )

    // Localized title ("Office"), never stored group.name ("Office HQ").
    expect(screen.getByTestId('pixel-office-probe').textContent).toBe('closed')
    expect(document.querySelector('[data-office-chat-title]')?.textContent).toBe('Office')
    expect(screen.queryByText('Office HQ')).toBeNull()
    await waitFor(() => {
      expect(document.querySelector('[data-office-chat-people-count]')?.textContent).toContain(
        '3 people'
      )
    })

    // Commander is placed first and carries the commander star mark.
    const faces = Array.from(document.querySelectorAll<HTMLElement>('[data-office-member-face]'))
    expect(faces.map((el) => el.getAttribute('data-office-member-face'))).toEqual([
      'fable',
      'sage',
      'nova'
    ])
    expect(faces[0]?.getAttribute('data-office-commander')).toBe('true')
    expect(faces[0]?.querySelector('[data-office-commander-mark]')).toBeTruthy()
    expect(document.querySelector('[data-office-reply-line]')?.textContent).toBe(
      'Replies: Commander (Fable 5.2), set in the pixel office'
    )

    // Header "Open Pixel Office" button calls openPixelOffice().
    await user.click(document.querySelector<HTMLElement>('[data-office-open-pixel-office]')!)
    expect(screen.getByTestId('pixel-office-probe').textContent).toBe('open:')
    act(() => closePixelOffice())

    // Commander's own face menu omits "Set as commander" and opens Pixel Office with memberId.
    await user.click(faces[0]!)
    expect(screen.queryByRole('menuitem', { name: 'Set as commander' })).toBeNull()
    const openCommanderItem = screen.getByRole('menuitem', { name: 'Open in Pixel Office' })
    await user.click(openCommanderItem)
    expect(screen.getByTestId('pixel-office-probe').textContent).toBe('open:m-fable')
    act(() => closePixelOffice())

    // Non-commander face ("Sage") shows "Set as commander" -> confirm dialog -> sends exactly 1 set-commander intent via tower-actions.
    await user.click(faces[1]!)
    await user.click(screen.getByRole('menuitem', { name: 'Set as commander' }))
    expect(screen.getByText('Set Sage as commander?')).toBeTruthy()
    expect(appliedIntents).toHaveLength(0)

    await user.click(screen.getByRole('button', { name: 'Confirm' }))
    await waitFor(() => {
      expect(appliedIntents).toHaveLength(1)
    })
    expect(appliedIntents[0]).toMatchObject({ type: 'set-commander', memberId: 'm-sage' })
    expect(groupRpcSpy).not.toHaveBeenCalled()

    // Strip order and reply line follow the new commander immediately.
    await waitFor(() => {
      const updatedFaces = Array.from(
        document.querySelectorAll<HTMLElement>('[data-office-member-face]')
      )
      expect(updatedFaces[0]?.getAttribute('data-office-member-face')).toBe('sage')
      expect(updatedFaces[0]?.getAttribute('data-office-commander')).toBe('true')
      expect(document.querySelector('[data-office-reply-line]')?.textContent).toBe(
        'Replies: Commander (Sage), set in the pixel office'
      )
    })
  })

  it('shows no-commander text, overflow popover for 32+ members, not-in-chat reasons, and locked header menu', async () => {
    const user = userEvent.setup()
    const localBots = Array.from({ length: 34 }, (_, idx) =>
      makeBot(`bot-${idx + 1}`, `Bot ${idx + 1}`)
    )
    const remoteHostId = toRuntimeExecutionHostId('env-peer')

    currentTowerState = {
      schemaVersion: TOWER_SCHEMA_VERSION,
      revision: 1,
      nextEmployeeNo: 40,
      commanderMemberId: null,
      commanderSince: null,
      commanderChosenByOwner: true,
      members: [
        ...localBots.map((bot, idx) => makeBotMember(`m-${idx + 1}`, idx + 1, bot.id, bot.name)),
        makeSessionMember('m-sess', 35, 'Terminal Sam'),
        makeBotMember('m-remote', 36, 'remote-1', 'Peer Bot', remoteHostId)
      ],
      acceptedRequests: [],
      listingReadAt: {}
    }
    const group = makeOfficeGroup(
      localBots.slice(0, 32).map((bot) => bot.id),
      null
    )

    render(
      <TooltipProvider>
        <OfficeChatHeader group={group} bots={localBots} />
      </TooltipProvider>
    )

    await waitFor(() => {
      expect(document.querySelector('[data-office-chat-people-count]')?.textContent).toContain(
        '36 people'
      )
    })
    expect(document.querySelector('[data-office-reply-line]')?.textContent).toBe(
      'No commander: address someone with @'
    )

    // Bounded strip with +25 overflow button (7 visible + 25 overflow = 32 in chat).
    const overflowBtn = document.querySelector<HTMLButtonElement>('[data-office-members-overflow]')!
    expect(overflowBtn.textContent).toBe('+25')
    await user.click(overflowBtn)
    expect(screen.getByText('More in chat (25)')).toBeTruthy()
    expect(screen.getByText('Bot 32')).toBeTruthy()

    // "4 not in chat" chip opens popover listing all 3 localized reasons.
    const notInChatBtn = document.querySelector<HTMLButtonElement>(
      '[data-office-not-in-chat-chip]'
    )!
    expect(notInChatBtn.textContent).toContain('4 not in chat')
    fireEvent.click(notInChatBtn)
    expect(await screen.findByText('In the Pixel Office, not in this chat')).toBeTruthy()
    expect(screen.getByText('Terminal Sam')).toBeTruthy()
    expect(screen.getByText('not a Bot')).toBeTruthy()
    expect(screen.getByText('Peer Bot')).toBeTruthy()
    expect(screen.getByText('on another computer')).toBeTruthy()
    expect(screen.getByText('Bot 33')).toBeTruthy()
    expect(screen.getAllByText('over the 32 limit')).toHaveLength(2)

    // Header more menu locks Manage members and omits Delete/Rename.
    await user.click(document.querySelector<HTMLButtonElement>('[data-office-chat-more]')!)
    const manageItem = document.querySelector<HTMLElement>('[data-office-manage-members-disabled]')!
    expect(manageItem.getAttribute('aria-disabled')).toBe('true')
    expect(screen.queryByRole('menuitem', { name: /Delete group/i })).toBeNull()
    expect(screen.queryByRole('menuitem', { name: /Rename/i })).toBeNull()
  })
})
