// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ConfirmationDialogContext } from '@/components/dismiss/confirmation/confirmation-dialog-context'
import {
  closePixelOffice,
  usePixelOfficeDialogState
} from '@/components/loft/pixel-office-dialog-state'
import { SidebarBotsSection } from '@/components/bots/SidebarBotsSection'
import { TooltipProvider } from '@/components/ui/tooltip'
import { openBotGroup } from '@/lib/bot-group-catalog'
import type * as BotGroupCatalog from '@/lib/bot-group-catalog'
import { publishBotGroups } from '@/lib/bot-group-catalog-snapshot'
import { publishBots, setBotHostListing } from '@/lib/bot-catalog-snapshot'
import { makeFolderWorkspace } from '@/store/folder-workspaces/folder-workspace.test-fixture'
import { useAppStore } from '@/store'
import { mascotAvatar } from '../../../../shared/bot-avatar'
import type { Bot } from '../../../../shared/bot-types'
import type { BotGroup } from '../../../../shared/bots/bot-group'
import { getDefaultSettings } from '../../../../shared/loft-profiles/constants'
import { OFFICE_SECTION_GROUP_KEY } from '../../../../shared/sidebar-list/sections/group-keys'
import { OfficeEmptyRow } from './OfficeEmptyRow'
import { SidebarOfficeRow } from './SidebarOfficeRow'
import { SidebarOfficeSection } from './SidebarOfficeSection'

vi.mock('@/lib/bot-group-catalog', async (original) => ({
  ...(await original<typeof BotGroupCatalog>()),
  openBotGroup: vi.fn().mockResolvedValue(undefined)
}))

vi.mock('@/runtime/rpc/calls/runtime-rpc-call', () => ({
  callRuntimeRpc: async (_target: unknown, method: string) =>
    method === 'bots.groups.list'
      ? { groups: mockedGroups }
      : { bots: mockedBots, threadReplies: true }
}))

let mockedBots: Bot[] = []
let mockedGroups: BotGroup[] = []
let uiSetSpy = vi.fn().mockResolvedValue(undefined)

function makeBot(id: string, name: string, order: number): Bot {
  return {
    id,
    name,
    hostId: 'local',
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
    sidebarOrder: order,
    createdAt: order + 1,
    updatedAt: order + 1
  }
}

function makeGroup(overrides: Partial<BotGroup>): BotGroup {
  return {
    id: 'group-office',
    name: 'Office',
    hostId: 'local',
    revision: 1,
    folder: 'group-office',
    folderWorkspaceId: 'fw-group-office',
    createdAt: 1,
    members: [
      { botId: 'sage', sessionId: 'bot-group-member-sage' },
      { botId: 'fable', sessionId: 'bot-group-member-fable' },
      { botId: 'nova', sessionId: 'bot-group-member-nova' }
    ],
    replyMode: { kind: 'bot', botId: 'fable' },
    latest: {
      authorName: 'Fable 5.2',
      text: 'Status check complete.',
      at: Date.now() - 60_000
    },
    managedBy: 'office',
    ...overrides
  }
}

function PixelOfficeOpenObserver(): React.JSX.Element {
  const { open } = usePixelOfficeDialogState()
  return <span data-testid="pixel-office-open">{open ? 'open' : 'closed'}</span>
}

const decline = async (): Promise<boolean> => false

describe('Office sidebar section, row, empty state, and Bots filter', () => {
  beforeEach(() => {
    mockedBots = [
      makeBot('sage', 'Sage', 0),
      makeBot('fable', 'Fable 5.2', 1),
      makeBot('nova', 'Nova', 2),
      makeBot('kit', 'Kit', 3),
      makeBot('milo', 'Milo', 4)
    ]
    mockedGroups = []
    uiSetSpy = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('api', { ui: { set: uiSetSpy } })
    closePixelOffice()
    vi.mocked(openBotGroup).mockClear()
    setBotHostListing(
      { hosts: [{ hostId: 'local', state: 'live' }], updateNeeded: [] },
      undefined,
      true
    )
    publishBots(mockedBots, { threadReplies: true, webhooks: undefined }, 'local')
    publishBotGroups([], 'local')
    useAppStore.setState({
      settings: getDefaultSettings('/fixture'),
      collapsedGroups: new Set(),
      folderWorkspaces: [
        ...mockedBots.map((bot) =>
          makeFolderWorkspace({
            id: bot.folderWorkspaceId,
            name: bot.name,
            folderPath: `/fixture/bots/${bot.folder}`
          })
        ),
        makeFolderWorkspace({
          id: 'fw-group-office',
          name: 'Office',
          folderPath: '/fixture/bots/group-office',
          isUnread: true
        }),
        makeFolderWorkspace({
          id: 'fw-group-user-office',
          name: 'Office',
          folderPath: '/fixture/bots/group-user-office'
        })
      ]
    })
  })

  afterEach(() => {
    cleanup()
    closePixelOffice()
    vi.unstubAllGlobals()
    useAppStore.setState(useAppStore.getInitialState(), true)
  })

  it('renders the managed Office row with commander first, count, preview, unread state, click-to-open, and locked menu', async () => {
    const group = makeGroup({})
    const home = makeFolderWorkspace({
      id: group.folderWorkspaceId,
      name: 'Office',
      folderPath: '/fixture/bots/group-office',
      isUnread: true
    })
    const onOpen = vi.fn()
    render(
      <TooltipProvider>
        <SidebarOfficeRow
          group={group}
          home={home}
          members={mockedBots.slice(0, 3)}
          commanderBotId="fable"
          isActive={false}
          onOpen={onOpen}
        />
      </TooltipProvider>
    )

    expect(screen.getByText('Office')).toBeTruthy()
    expect(screen.getByText('3 people')).toBeTruthy()
    expect(screen.getByText('Fable 5.2: Status check complete.')).toBeTruthy()
    expect(screen.getByText('Unread:')).toBeTruthy()

    // Commander ("Fable 5.2") is placed in the primary front slot of BotGroupFaces.
    const faces = screen.getByTestId('bot-group-faces')
    expect(faces.children.length).toBe(3)

    // Clicking opens the managed group chat.
    const surface = document.querySelector<HTMLElement>('[data-worktree-card-surface="true"]')!
    await act(async () => {
      fireEvent.click(surface)
    })
    expect(openBotGroup).toHaveBeenCalledWith(group)
    expect(onOpen).toHaveBeenCalledTimes(1)

    // Right-click menu must NOT offer Rename, Manage members, or Delete group.
    fireEvent.contextMenu(surface)
    expect(screen.queryByRole('menuitem', { name: /Manage members/i })).toBeNull()
    expect(screen.queryByRole('menuitem', { name: /Delete group/i })).toBeNull()
    expect(screen.queryByRole('menuitem', { name: /^Rename$/i })).toBeNull()
    expect(screen.getByRole('menuitem', { name: /Mark Read/i })).toBeTruthy()
    expect(screen.getByRole('menuitem', { name: /Open Pixel Office/i })).toBeTruthy()
  })

  it('renders the empty row when no managed group exists and opens Pixel Office via shared state on click', () => {
    render(
      <TooltipProvider>
        <PixelOfficeOpenObserver />
        <OfficeEmptyRow />
      </TooltipProvider>
    )

    expect(screen.getByTestId('pixel-office-open').textContent).toBe('closed')
    fireEvent.click(screen.getByRole('button', { name: 'Add people in the Pixel Office' }))
    expect(screen.getByTestId('pixel-office-open').textContent).toBe('open')
  })

  it('folds with office-section key and shows commander-first faces plus overflow badge in the folded header', async () => {
    const officeGroup = makeGroup({
      members: mockedBots.map((bot) => ({
        botId: bot.id,
        sessionId: `bot-group-member-${bot.id}`
      })),
      replyMode: { kind: 'bot', botId: 'fable' }
    })
    mockedGroups = [officeGroup]
    publishBotGroups(mockedGroups, 'local')

    render(
      <TooltipProvider>
        <SidebarOfficeSection onOpenOffice={() => {}} reorderable />
      </TooltipProvider>
    )

    await screen.findByText('5 people')
    expect(document.querySelector('[data-office-collapsed-preview]')).toBeNull()

    // Click fold button to toggle `office-section` in collapsedGroups.
    const foldButton = document.querySelector<HTMLButtonElement>(
      '[data-sidebar-section-fold="office"]'
    )!
    await act(async () => {
      fireEvent.click(foldButton)
    })

    expect(useAppStore.getState().collapsedGroups.has(OFFICE_SECTION_GROUP_KEY)).toBe(true)
    expect(uiSetSpy).toHaveBeenCalledWith({
      collapsedGroups: [OFFICE_SECTION_GROUP_KEY]
    })
    expect(document.querySelector('[data-office-managed-row]')).toBeNull()

    // Folded header shows commander ("fable") first, followed by next two members, plus "+2" overflow.
    const renderedFaceIds = Array.from(
      document.querySelectorAll<HTMLElement>('[data-office-collapsed-face]')
    ).map((el) => el.getAttribute('data-office-collapsed-face'))
    expect(renderedFaceIds).toEqual(['fable', 'sage', 'nova'])
    expect(document.querySelector('[data-office-collapsed-overflow]')?.textContent).toBe('+2')
    expect(document.querySelector('[data-office-collapsed-unread]')).toBeTruthy()
  })

  it('excludes managedBy === "office" from Bots while keeping ordinary groups including one named "Office"', async () => {
    const managedOffice = makeGroup({
      id: 'group-office',
      name: 'Office',
      folderWorkspaceId: 'fw-group-office',
      managedBy: 'office',
      latest: { authorName: 'Fable 5.2', text: 'Managed office post', at: Date.now() }
    })
    const ordinaryOffice = makeGroup({
      id: 'group-user-office',
      name: 'Office',
      folderWorkspaceId: 'fw-group-user-office',
      managedBy: undefined,
      latest: { authorName: 'Sage', text: 'Ordinary user group post', at: Date.now() }
    })
    mockedGroups = [managedOffice, ordinaryOffice]
    publishBotGroups(mockedGroups, 'local')

    render(
      <ConfirmationDialogContext.Provider value={decline}>
        <TooltipProvider>
          <SidebarBotsSection onOpenBot={() => {}} />
        </TooltipProvider>
      </ConfirmationDialogContext.Provider>
    )

    expect(await screen.findByText('Sage: Ordinary user group post')).toBeTruthy()
    expect(screen.queryByText('Fable 5.2: Managed office post')).toBeNull()
  })

  it('shows the clickable add hint when the managed Office group has 0 members and restores the row when a person is added back', async () => {
    const emptyOffice = makeGroup({
      members: [],
      replyMode: { kind: 'mentions' },
      latest: undefined
    })
    mockedGroups = [emptyOffice]
    publishBotGroups(mockedGroups, 'local')

    render(
      <TooltipProvider>
        <PixelOfficeOpenObserver />
        <SidebarOfficeSection onOpenOffice={() => {}} />
      </TooltipProvider>
    )

    expect(document.querySelector('[data-office-managed-row]')).toBeNull()
    expect(screen.queryByText('0 people')).toBeNull()
    const emptyRow = document.querySelector<HTMLButtonElement>('[data-office-empty-row]')!
    expect(emptyRow.textContent).toContain('Add people in the Pixel Office')
    fireEvent.click(emptyRow)
    expect(screen.getByTestId('pixel-office-open').textContent).toBe('open')

    // Adding a member back to the same group id restores the normal Office row.
    const restoredOffice = makeGroup({
      id: emptyOffice.id,
      revision: 2,
      members: [{ botId: 'fable', sessionId: 'bot-group-member-fable' }],
      replyMode: { kind: 'bot', botId: 'fable' }
    })
    mockedGroups = [restoredOffice]
    act(() => {
      publishBotGroups(mockedGroups, 'local')
    })

    expect(await screen.findByText('1 person')).toBeTruthy()
    expect(document.querySelector('[data-office-empty-row]')).toBeNull()
    expect(document.querySelector('[data-office-managed-row]')).toBeTruthy()
  })
})
