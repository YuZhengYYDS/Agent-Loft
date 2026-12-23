// Home Chat has no row in the bot's sidebar list: everything its row carried (workers, paging, notes,
// state, folded counts) must still reach the bot's row or list under it, folded or not.
import { describe, expect, it } from 'vitest'
import type { BotChatTreeChat, BotChatTreeWorker } from './bot-chat-tree'
import { NO_HOME_CHAT_ID } from './bot-chat-tree-homes'
import { withBotHomeChatStatus, type BotRowStatus } from './bot-row-status'
import { botSidebarListedChats } from './bot-sidebar-chat-groups'
import { botSidebarHomeFacts, buildBotSidebarHomeTree } from './bot-sidebar-tree'

const worker = (
  worktreeId: string,
  state: BotChatTreeWorker['state'],
  note?: BotChatTreeWorker['note']
): BotChatTreeWorker => ({
  key: worktreeId,
  title: worktreeId,
  state,
  startedAt: 1,
  worktreeId,
  ...(note ? { note } : {})
})

function chat(
  chatId: string,
  origin: BotChatTreeChat['origin'],
  extra: Partial<BotChatTreeChat> = {}
): BotChatTreeChat {
  const running = extra.running ?? []
  return {
    chatId,
    title: chatId,
    origin,
    live: 'idle',
    lastActiveAt: 1_000,
    unread: false,
    closed: false,
    tab: true,
    running,
    runningTotal: running.length,
    finished: [],
    finishedTotal: 0,
    failedTotal: 0,
    ...extra
  }
}

const HOME = chat('home', 'home', {
  live: 'needs-you',
  unread: true,
  lastActiveAt: 5_000,
  running: [
    worker('ask', 'needs-you'),
    worker('build', 'running'),
    worker('rescued', 'running', 'from-closed-chat')
  ]
})
const SIDE = chat('side', 'side', { running: [worker('side-work', 'running')] })
// No tab here: its chat is not listed, so the viewer's own live line in it goes under Home.
const UNLISTED = chat('elsewhere', 'side', {
  tab: false,
  running: [worker('mine-elsewhere', 'running')]
})
// No chat names them: they sit under Home.
const SETTLED = ['old-1', 'old-2', 'old-3', 'old-4'].map((id) => ({ id }))
const WORKSPACES = [
  { id: 'ask' },
  { id: 'build' },
  { id: 'rescued' },
  { id: 'side-work' },
  { id: 'mine-elsewhere' },
  ...SETTLED
]
const WORKSPACE_CHATS: Record<string, string> = {
  ask: 'home',
  build: 'home',
  rescued: 'home',
  'side-work': 'side',
  'mine-elsewhere': 'elsewhere'
}

function homeTree(botFolded: boolean, chats = [HOME, SIDE, UNLISTED], steps = 0) {
  return buildBotSidebarHomeTree({
    botFolded,
    chats,
    workspaces: WORKSPACES,
    workspaceChats: WORKSPACE_CHATS,
    foldOf: () => 'open',
    stepsOf: (chatId) => (chatId === 'home' ? steps : 0),
    activeLineId: null,
    lineLive: new Map([['mine-elsewhere', 1]])
  })
}

const lineIds = (lines: readonly { id: string }[]) => lines.map((line) => line.id)

describe('the bot sidebar without a Home Chat row', () => {
  it('lists no Home row for any bot, whether its Home is made, unmade or replaced', () => {
    const variants: BotChatTreeChat[][] = [
      [HOME, SIDE],
      [chat(NO_HOME_CHAT_ID, 'home'), SIDE],
      [chat('ended-home', 'home', { closed: true }), chat(NO_HOME_CHAT_ID, 'home'), SIDE]
    ]
    for (const chats of variants) {
      expect(botSidebarListedChats(chats).some((entry) => entry.origin === 'home')).toBe(true)
      for (const botFolded of [false, true]) {
        const tree = homeTree(botFolded, chats)
        expect(tree.chats.map((view) => view.chat.chatId)).toEqual(['side'])
        expect(tree.home?.chat.origin).toBe('home')
        expect(tree.home?.chat.closed).toBe(false)
      }
    }
  })

  it('(b) lists Home workers straight under an unfolded bot, with paging, notes and moved live lines', () => {
    const tree = homeTree(false)
    expect(tree.home?.open).toBe(true)
    // Live first; the viewer's live line from a chat with no row moved here; then the last settled few.
    expect(lineIds(tree.home?.lines ?? [])).toEqual([
      'ask',
      'build',
      'rescued',
      'mine-elsewhere',
      'old-1',
      'old-2'
    ])
    expect(tree.home?.paging).toEqual({ count: 2 })
    expect(lineIds(homeTree(false, undefined, 1).home?.lines ?? [])).toHaveLength(8)
    expect(tree.notes.get('rescued')).toBe('from-closed-chat')
    expect(tree.notes.get('mine-elsewhere')).toBe('from-closed-chat')
    expect(tree.stray).toEqual([])
  })

  it('(c) carries Home state to the bot row, and its folded counts only while the bot is folded', () => {
    const open = botSidebarHomeFacts(homeTree(false).home)
    const folded = botSidebarHomeFacts(homeTree(true).home)
    expect(open).toEqual({
      chatId: 'home',
      live: 'needs-you',
      unread: true,
      lastActiveAt: 5_000,
      counts: null
    })
    // Its own needs-you and running workers, plus the viewer's live line that moved under it.
    expect(folded).toEqual({ ...open, counts: { waiting: 1, running: 3 } })
  })

  it('folded and unfolded bots differ only in whether Home is open and counts its workers', () => {
    const open = homeTree(false)
    const folded = homeTree(true)
    expect(folded.chats.map((view) => view.chat.chatId)).toEqual(
      open.chats.map((view) => view.chat.chatId)
    )
    expect(folded.home?.chat).toEqual(open.home?.chat)
    expect(folded.home?.open).toBe(false)
    expect(folded.home?.trailing).toEqual({
      kind: 'summary',
      counts: { waiting: 1, running: 3 }
    })
  })

  it('(c) never lets the bot row hide Home needing you', () => {
    const statuses: BotRowStatus[] = ['working', 'permission', 'active', 'inactive']
    for (const status of statuses) {
      expect(withBotHomeChatStatus(status, 'needs-you')).toBe('permission')
      expect(withBotHomeChatStatus(status, 'replying')).toBe(
        status === 'permission' ? 'permission' : 'working'
      )
      expect(withBotHomeChatStatus(status, 'idle')).toBe(status)
      expect(withBotHomeChatStatus(status, undefined)).toBe(status)
    }
  })
})
