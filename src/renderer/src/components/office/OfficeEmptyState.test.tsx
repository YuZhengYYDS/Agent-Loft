// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TooltipProvider } from '@/components/ui/tooltip'
import type { Bot } from '../../../../shared/bot-types'
import type { BotGroup } from '../../../../shared/bots/bot-group'
import {
  closePixelOffice,
  usePixelOfficeDialogState
} from '@/components/loft/pixel-office-dialog-state'
import { BotGroupChat } from '@/components/bots/BotGroupChat'

const managedOfficeGroup: BotGroup = {
  id: 'group-office',
  name: 'Office HQ',
  hostId: 'local',
  revision: 1,
  createdAt: 1,
  folder: 'group-office',
  folderWorkspaceId: 'fw-group-office',
  replyMode: { kind: 'bot', botId: 'bot-a' },
  members: [{ botId: 'bot-a', sessionId: 'sess-office-a' }],
  managedBy: 'office'
}

const ordinaryNamedOfficeGroup: BotGroup = {
  ...managedOfficeGroup,
  id: 'group-plain-office',
  name: 'Office',
  folder: 'group-plain-office',
  folderWorkspaceId: 'fw-plain-office',
  members: [{ botId: 'bot-a', sessionId: 'sess-plain-a' }],
  managedBy: undefined
}

const emptyManagedOfficeGroup: BotGroup = {
  ...managedOfficeGroup,
  id: 'group-office-empty',
  members: [],
  replyMode: { kind: 'mentions' }
}

const allGroups: readonly BotGroup[] = [
  managedOfficeGroup,
  emptyManagedOfficeGroup,
  ordinaryNamedOfficeGroup
]
const allBots: readonly Bot[] = [
  {
    id: 'bot-a',
    name: 'Fable 5.2',
    hostId: 'local',
    folder: 'bot-a',
    folderWorkspaceId: 'fw-a',
    agent: 'codex',
    avatar: null,
    paused: false,
    permissionMode: 'ask',
    notifications: { needsPermission: true, taskComplete: true, couldNotFinish: true },
    members: [],
    slack: null,
    chatSessionId: null,
    linear: null,
    github: null,
    createdAt: 1,
    updatedAt: 1
  }
]

vi.mock('@/lib/bot-group-list', () => ({ useBotGroups: () => allGroups }))
vi.mock('@/lib/bot-catalog', () => ({ useBots: () => allBots }))
vi.mock('@/components/bots/use-bot-group-transcript', () => ({
  useBotGroupTranscript: (group: BotGroup | undefined) => ({
    data: group ? { group, messages: [], hasEarlier: false } : null,
    apply: vi.fn(),
    loadEarlier: vi.fn()
  })
}))
vi.mock('@/components/bots/use-bot-group-room-read', () => ({ useBotGroupRoomRead: () => {} }))
vi.mock('@/components/bots/BotGroupTranscriptOwner', () => ({
  BotGroupTranscriptOwner: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  useBotGroupFileContexts: () => new Map()
}))
vi.mock('@/components/bots/use-bot-group-composer-room', () => ({
  useBotGroupComposerRoom: () => ({
    room: undefined,
    mentionNames: [],
    recipientId: null,
    localBots: allBots
  }),
  useBotGroupRoomNotices: () => ({ notices: [], setError: () => {} })
}))
vi.mock('@/components/bots/use-bot-group-composer-transport', () => ({
  useBotGroupComposerTransport: () => ({
    transport: undefined,
    pendingPost: null,
    retryPendingPost: vi.fn(),
    discardPendingPost: vi.fn()
  })
}))
vi.mock('@/components/bots/use-bot-transcript-follow', () => ({
  useBotTranscriptFollow: () => ({
    transcriptRef: { current: null },
    scrollRef: { current: null },
    contentRef: { current: null },
    scrollerProps: {},
    toolRunScroll: {},
    forwardedGesture: {},
    showJump: false,
    jumpToLatest: vi.fn(),
    scrollMessageToTop: vi.fn()
  })
}))
vi.mock('@/components/native-chat/use-native-chat-surface', () => ({
  useNativeChatSurface: () => ({
    onLinkClick: vi.fn(),
    requestLinkActions: vi.fn(),
    rootRef: { current: null },
    find: { isOpen: false, query: '' }
  })
}))
vi.mock('@/components/native-chat/NativeChatSurface', () => ({
  NativeChatSurface: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  NativeChatSurfaceFindBar: () => null
}))
vi.mock('@/components/native-chat/attachments/intake/NativeChatPaneFileDropSurface', () => ({
  NativeChatPaneFileDropSurface: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  )
}))
vi.mock('@/components/native-chat/NativeChatTranscriptViewport', () => ({
  NativeChatTranscriptViewport: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  )
}))
vi.mock('@/components/native-chat/NativeChatTranscriptColumn', () => ({
  NativeChatTranscriptColumn: ({ children }: { children: React.ReactNode }) => <div>{children}</div>
}))
vi.mock('@/components/native-chat/composer/NativeChatComposer', () => ({
  NativeChatComposer: () => null
}))
vi.mock('@/components/bots/BotGroupApprovalDock', () => ({
  BotGroupApprovalDock: () => null
}))
vi.mock('@/components/bots/use-bot-group-room-links', () => ({
  useBotGroupLinkContextFor: () => () => null
}))
vi.mock('@/components/bots/BotGroupSessionReader', () => ({
  BotGroupSessionReader: () => null,
  useBotGroupSessions: () => ({ sessions: new Map(), report: vi.fn() })
}))
vi.mock('./OfficeChatHeader', () => ({
  OfficeChatHeader: () => null
}))

describe('Office empty state copy', () => {
  afterEach(() => {
    cleanup()
  })

  it('omits @everyone for the managed Office group and keeps ordinary groups (including one named Office) unchanged', () => {
    const officeView = render(
      <TooltipProvider>
        <BotGroupChat roomId="group-office" tabId="tab-office" isVisible isFocusedGroup />
      </TooltipProvider>
    )
    expect(
      screen.getByText('Messages go to the commander. Use @Name to reach someone else.')
    ).toBeTruthy()
    expect(screen.queryByText(/@everyone/)).toBeNull()
    officeView.unmount()

    render(
      <TooltipProvider>
        <BotGroupChat roomId="group-plain-office" tabId="tab-plain" isVisible isFocusedGroup />
      </TooltipProvider>
    )
    expect(
      screen.getByText(
        'Start a conversation with this group. Mention bots with @Name or @everyone.'
      )
    ).toBeTruthy()
  })

  it('shows the clickable add hint in the empty Office chat area when the Office has 0 members', () => {
    function Probe(): React.JSX.Element {
      const { open } = usePixelOfficeDialogState()
      return <span data-testid="probe">{open ? 'open' : 'closed'}</span>
    }
    closePixelOffice()
    render(
      <TooltipProvider>
        <Probe />
        <BotGroupChat roomId="group-office-empty" tabId="tab-empty" isVisible isFocusedGroup />
      </TooltipProvider>
    )
    const hint = document.querySelector<HTMLButtonElement>('[data-office-transcript-empty-hint]')!
    expect(hint.textContent).toBe('Add people in the Pixel Office')
    fireEvent.click(hint)
    expect(screen.getByTestId('probe').textContent).toBe('open')
    closePixelOffice()
  })
})
