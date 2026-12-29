import {
  chatPaneKey,
  chatPaneKeySessionId
} from '../../../../../shared/agent-session/view/chat-pane-address'
import type { DashboardCard } from '../../../../../shared/agent-status/presentation/dashboard-snapshot'
import type { Bot } from '../../../../../shared/bot-types'
import { isBotGroupMemberSession } from '../../../../../shared/bots/bot-group'
import type { ExecutionHostId } from '../../../../../shared/execution-host/execution-host'
import { folderWorkspaceKey } from '../../../../../shared/workspace/identity/workspace-scope'
import type { OfficeRow } from '../office-state-model'
import { towerEntryFactKey, type TowerEntryFact } from './tower-entry-facts'
import { towerHomeKey } from './tower-keys'
import {
  NO_TOWER_NATIVE_QUESTIONS,
  towerNativeQuestionKey,
  towerPendingQuestion
} from './tower-native-questions'
import type { TowerRoomSession } from './tower-room-rows'
import { sortTowerSessionRows, type TowerSessionRow } from './tower-sessions'
import { towerSeenEndedTurn, towerSessionStatus } from './tower-status'

/** A live DashboardCard without a local tab in this window (background bot run or tabless/other-window worker). */
export type TowerCardSession = {
  hostId: string
  card: DashboardCard
  botName: string | null
  chatSessionId: string | null
}

export const towerCardSessionId = (entry: Pick<TowerCardSession, 'hostId' | 'card'>): string =>
  JSON.stringify(['card', entry.hostId, entry.card.paneKey])

/** Routes a click on a tabless card row to its bot chat/Home, its dashboard target, or its workspace. */
export function openTowerCardSession(
  entry: TowerCardSession,
  bots: readonly Bot[],
  deps: {
    openBotHome: (bot: Bot) => boolean
    openBotSession?: (bot: Bot, sessionId: string) => boolean
    revealCard: (card: DashboardCard, chatSessionId: string | null) => boolean
    openChatSession?: (args: { hostId: string; worktreeId: string; sessionId: string }) => boolean
    activateWorkspace: (worktreeId: string, executionHostId?: ExecutionHostId) => boolean
  }
): boolean {
  const bot = bots.find(
    (candidate) =>
      candidate.hostId === entry.hostId &&
      folderWorkspaceKey(candidate.folderWorkspaceId) === entry.card.worktreeId
  )
  if (bot) {
    if (entry.chatSessionId && entry.chatSessionId !== bot.chatSessionId && deps.openBotSession) {
      return deps.openBotSession(bot, entry.chatSessionId)
    }
    return deps.openBotHome(bot)
  }
  if (deps.revealCard(entry.card, entry.chatSessionId)) {
    return true
  }
  if (entry.chatSessionId && deps.openChatSession) {
    return deps.openChatSession({
      hostId: entry.hostId,
      worktreeId: entry.card.worktreeId,
      sessionId: entry.chatSessionId
    })
  }
  return deps.activateWorkspace(entry.card.worktreeId, entry.card.executionHostId)
}

/**
 * Unmatched live dashboard cards belonging to a bot home (background runs/chats) or carrying a
 * `parentPaneKey` (dispatched workers/sub-workers whose tab is closed or lives in another window).
 */
export function towerTablessCardSessions(
  cards: readonly DashboardCard[],
  projectionRows: readonly {
    card?: Pick<DashboardCard, 'paneKey'>
    tab: Pick<OfficeRow['tab'], 'entityId'>
    target: Pick<OfficeRow['target'], 'contentType' | 'executionHostId'>
  }[],
  roomEntries: readonly Pick<TowerRoomSession, 'group' | 'card'>[],
  bots: readonly Pick<Bot, 'hostId' | 'folderWorkspaceId' | 'name'>[]
): TowerCardSession[] {
  const covered = new Set<string>()
  for (const row of projectionRows) {
    const hostId = row.target.executionHostId
    if (!hostId) {
      continue
    }
    if (row.card) {
      covered.add(JSON.stringify([hostId, row.card.paneKey]))
    }
    if (row.target.contentType === 'agent-session') {
      covered.add(JSON.stringify([hostId, chatPaneKey(row.tab.entityId)]))
    }
  }
  for (const entry of roomEntries) {
    covered.add(JSON.stringify([entry.group.hostId, entry.card.paneKey]))
  }
  const botByHome = new Map(
    bots.map((bot) => [towerHomeKey(bot.hostId, folderWorkspaceKey(bot.folderWorkspaceId)), bot])
  )
  const result: TowerCardSession[] = []
  for (const card of cards) {
    const hostId = card.executionHostId
    if (!hostId) {
      continue
    }
    const coverKey = JSON.stringify([hostId, card.paneKey])
    if (covered.has(coverKey)) {
      continue
    }
    const chatSessionId = chatPaneKeySessionId(card.paneKey)
    const bot =
      chatSessionId && isBotGroupMemberSession(chatSessionId)
        ? undefined
        : botByHome.get(towerHomeKey(hostId, card.worktreeId))
    if (!bot && !card.parentPaneKey) {
      continue
    }
    covered.add(coverKey)
    result.push({
      hostId,
      card,
      botName: bot?.name ?? null,
      chatSessionId
    })
  }
  return result
}

export function buildTowerCardRows(
  entries: readonly TowerCardSession[],
  facts: ReadonlyMap<string, TowerEntryFact>,
  nativeQuestions: ReadonlyMap<string, string> = NO_TOWER_NATIVE_QUESTIONS
): TowerSessionRow[] {
  const rows = entries.map((entry): TowerSessionRow => {
    const { hostId, card, botName, chatSessionId } = entry
    const isChat = chatSessionId !== null
    const sessionKey = isChat ? card.paneKey : `${card.tabId}:${card.leafId ?? ''}`
    const fact = facts.get(towerEntryFactKey(hostId, card.paneKey))
    const workspace = [
      ...new Set([card.hostLabel, botName, card.repoName, card.worktreeName].filter(Boolean))
    ].join(' / ')
    const title =
      card.conversationName?.trim() || card.task?.trim() || card.worktreeName || card.agentType
    return {
      view: {
        id: towerCardSessionId(entry),
        title,
        kind: isChat ? 'chat' : 'terminal',
        origin: 'home',
        homeChat: false,
        status: towerSessionStatus({
          card,
          launchOutcome: null,
          pendingInputOrApproval: fact?.pendingInputOrApproval ?? false
        }),
        workspace,
        model: fact?.model ?? null,
        pendingQuestion: towerPendingQuestion(
          card,
          nativeQuestions.get(towerNativeQuestionKey(hostId, sessionKey))
        ),
        updatedAt: card.statusUpdatedAt || card.finishedAt || card.stateChangedAt || null,
        active: false
      },
      sessionKey,
      hostId,
      worktreeId: card.worktreeId,
      agent: card.agentType === 'unknown' ? 'claude' : card.agentType,
      task: card.task?.trim() || null,
      endedTurn: towerSeenEndedTurn(card),
      finishedAt: card.finishedAt ?? null,
      paneKey: card.paneKey,
      entityId: chatSessionId ?? card.tabId,
      parentPaneKey: card.parentPaneKey ?? null,
      dispatchId: fact?.dispatchId ?? null,
      dispatchStatus: fact?.dispatchStatus ?? null,
      hasCard: true,
      tabless: true
    }
  })
  return sortTowerSessionRows(rows)
}
