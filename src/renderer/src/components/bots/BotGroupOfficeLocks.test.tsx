// @vitest-environment happy-dom
import { cleanup, render, renderHook, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ConfirmationDialogContext } from '@/components/dismiss/confirmation/confirmation-dialog-context'
import { TooltipProvider } from '@/components/ui/tooltip'
import type * as BotHostsModule from '@/lib/bot-hosts'
import { publishBotGroups } from '@/lib/bot-group-catalog-snapshot'
import { botGroupRoomLabel } from '@/lib/bot-group-room-label'
import { renameBotGroupRoom } from '@/lib/bot-group-room-rename'
import { mascotAvatar } from '../../../../shared/bot-avatar'
import type { Bot } from '../../../../shared/bot-types'
import type { BotGroup } from '../../../../shared/bots/bot-group'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../shared/execution-host/execution-host'
import { BotGroupPanelHeader } from './BotGroupPanelHeader'
import { BotGroupReplyPicker } from './BotGroupReplyPicker'
import { useBotGroupComposerRoom } from './use-bot-group-composer-room'

const groupRpcSpy = vi.fn()
const botRpcSpy = vi.fn()

vi.mock('@/lib/bot-group-rpc', () => ({
  callBotGroupRpc: (...args: unknown[]) => groupRpcSpy(...args)
}))
vi.mock('@/lib/bot-hosts', async (importOriginal) => ({
  ...(await importOriginal<typeof BotHostsModule>()),
  callBotRpc: (...args: unknown[]) => botRpcSpy(...args)
}))
vi.mock('@/lib/bot-host-views', () => ({
  useBotHostOffline: () => false
}))
vi.mock('./BotPanelHostLine', () => ({
  BotPanelHostLine: ({ children }: { children: (compact: boolean) => React.ReactNode }) => (
    <div>{children(false)}</div>
  )
}))
vi.mock('./BotRowActivityLine', () => ({
  useBotRowLine: () => ({ line: null, limit: null, now: 0 }),
  BotRowLineText: () => null
}))

const decline = async (): Promise<boolean> => false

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

const bots: readonly Bot[] = [makeBot('sage', 'Sage'), makeBot('fable', 'Fable 5.2')]

const managedOfficeGroup: BotGroup = {
  id: 'group-office',
  name: 'Office HQ',
  hostId: LOCAL_EXECUTION_HOST_ID,
  revision: 2,
  folder: 'group-office',
  folderWorkspaceId: 'fw-group-office',
  createdAt: 1,
  members: [
    { botId: 'sage', sessionId: 's-sage' },
    { botId: 'fable', sessionId: 's-fable' }
  ],
  threads: [
    {
      id: 'thread-office-1',
      title: 'Sprint check',
      createdAt: 2,
      members: [{ botId: 'fable', sessionId: 't-fable' }]
    }
  ],
  replyMode: { kind: 'bot', botId: 'fable' },
  managedBy: 'office'
}

const ordinaryNamedOfficeGroup: BotGroup = {
  ...managedOfficeGroup,
  id: 'group-ordinary-office',
  name: 'Office',
  folder: 'group-ordinary-office',
  folderWorkspaceId: 'fw-group-ordinary-office',
  managedBy: undefined
}

const ordinaryDevGroup: BotGroup = {
  ...managedOfficeGroup,
  id: 'group-dev',
  name: 'Agent Loft开发',
  folder: 'group-dev',
  folderWorkspaceId: 'fw-group-dev',
  managedBy: undefined
}

describe('Managed Office group locks vs ordinary groups', () => {
  beforeEach(() => {
    groupRpcSpy.mockReset()
    botRpcSpy.mockReset()
    botRpcSpy.mockResolvedValue({})
    publishBotGroups([managedOfficeGroup, ordinaryNamedOfficeGroup, ordinaryDevGroup], 'local')
  })

  afterEach(() => {
    cleanup()
  })

  it('disables BotGroupReplyPicker for managed Office group while keeping ordinary groups (including one named Office) interactive', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()

    const managed = render(
      <TooltipProvider>
        <BotGroupReplyPicker group={managedOfficeGroup} bots={bots} draft="" onChange={onChange} />
      </TooltipProvider>
    )
    const disabledPicker = document.querySelector<HTMLButtonElement>(
      '[data-office-reply-picker-disabled]'
    )!
    expect(disabledPicker.disabled).toBe(true)
    expect(screen.queryByText('Who answers your messages')).toBeNull()
    managed.unmount()

    for (const ordinary of [ordinaryNamedOfficeGroup, ordinaryDevGroup]) {
      const view = render(
        <TooltipProvider>
          <BotGroupReplyPicker group={ordinary} bots={bots} draft="" onChange={onChange} />
        </TooltipProvider>
      )
      const trigger = screen.getByRole('button', { name: /Replies:/ })
      expect(trigger.hasAttribute('disabled')).toBe(false)
      await user.click(trigger)
      expect(await screen.findByText('Who answers your messages')).toBeTruthy()
      view.unmount()
    }
  })

  it('locks BotGroupPanelHeader for managed Office group and leaves ordinary groups (including named Office) unchanged', async () => {
    const user = userEvent.setup()
    const managed = render(
      <ConfirmationDialogContext.Provider value={decline}>
        <TooltipProvider>
          <BotGroupPanelHeader
            group={managedOfficeGroup}
            members={bots}
            needsYou={0}
            working={0}
            next={null}
            now={0}
            filter={null}
          />
        </TooltipProvider>
      </ConfirmationDialogContext.Provider>
    )

    // Shows localized "Office", not stored "Office HQ".
    expect(screen.getByText('Office')).toBeTruthy()
    expect(screen.queryByText('Office HQ')).toBeNull()
    expect(screen.getByRole('button', { name: 'Group settings…' }).hasAttribute('disabled')).toBe(
      true
    )

    await user.click(screen.getByRole('button', { name: 'More' }))
    expect(screen.getByRole('menuitem', { name: 'Open Pixel Office' })).toBeTruthy()
    expect(
      screen.getByRole('menuitem', { name: 'Manage members…' }).getAttribute('aria-disabled')
    ).toBe('true')
    expect(screen.queryByRole('menuitem', { name: 'Delete group…' })).toBeNull()
    managed.unmount()

    for (const ordinary of [ordinaryNamedOfficeGroup, ordinaryDevGroup]) {
      const view = render(
        <ConfirmationDialogContext.Provider value={decline}>
          <TooltipProvider>
            <BotGroupPanelHeader
              group={ordinary}
              members={bots}
              needsYou={0}
              working={0}
              next={null}
              now={0}
              filter={null}
            />
          </TooltipProvider>
        </ConfirmationDialogContext.Provider>
      )
      expect(screen.getByText(ordinary.name)).toBeTruthy()
      expect(screen.getByRole('button', { name: 'Group settings…' }).hasAttribute('disabled')).toBe(
        false
      )
      await user.click(screen.getByRole('button', { name: 'More' }))
      expect(
        screen.getByRole('menuitem', { name: 'Manage members…' }).getAttribute('aria-disabled')
      ).toBeNull()
      expect(screen.getByRole('menuitem', { name: 'Delete group…' })).toBeTruthy()
      expect(screen.queryByRole('menuitem', { name: 'Open Pixel Office' })).toBeNull()
      view.unmount()
    }
  })

  it('sets Office composer placeholder, localizes room label, and refuses main Office room rename while keeping thread and ordinary group renames working', async () => {
    const managedHook = renderHook(() =>
      useBotGroupComposerRoom('scope-office', managedOfficeGroup, bots, vi.fn())
    )
    expect(managedHook.result.current.room?.placeholder).toBe('Message the commander, or @ someone')

    const ordinaryOfficeHook = renderHook(() =>
      useBotGroupComposerRoom('scope-ordinary', ordinaryNamedOfficeGroup, bots, vi.fn())
    )
    expect(ordinaryOfficeHook.result.current.room?.placeholder).toBe(
      'Message the group, @ to mention a bot'
    )

    expect(botGroupRoomLabel(managedOfficeGroup, undefined)).toBe('Office')
    expect(botGroupRoomLabel(managedOfficeGroup, 'thread-office-1')).toBe('Sprint check')
    expect(botGroupRoomLabel(ordinaryDevGroup, undefined)).toBe('Agent Loft开发')

    // Refuses renaming the managed Office main room, but allows renaming its threads and ordinary groups.
    await renameBotGroupRoom(managedOfficeGroup.id, 'Renamed', 'Office')
    expect(botRpcSpy).not.toHaveBeenCalled()

    await renameBotGroupRoom('thread-office-1', 'Updated thread', 'Sprint check')
    expect(botRpcSpy).toHaveBeenCalledWith(managedOfficeGroup, 'bots.groups.renameThread', {
      groupId: managedOfficeGroup.id,
      threadId: 'thread-office-1',
      title: 'Updated thread'
    })

    botRpcSpy.mockClear()
    await renameBotGroupRoom(ordinaryNamedOfficeGroup.id, 'Renamed Office', 'Office')
    expect(botRpcSpy).toHaveBeenCalledWith(ordinaryNamedOfficeGroup, 'bots.groups.update', {
      groupId: ordinaryNamedOfficeGroup.id,
      revision: ordinaryNamedOfficeGroup.revision,
      name: 'Renamed Office'
    })
  })
})
