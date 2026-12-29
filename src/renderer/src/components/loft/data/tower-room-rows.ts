import type { Translate } from '@/i18n/use-translate'
import { botGroupDisplayName } from '@/lib/bot-group-room-label'
import type { DashboardCard } from '../../../../../shared/agent-status/presentation/dashboard-snapshot'
import { chatPaneKey } from '../../../../../shared/agent-session/view/chat-pane-address'
import type { Bot } from '../../../../../shared/bot-types'
import type { BotGroup } from '../../../../../shared/bots/bot-group-record-schema'
import { folderWorkspaceKey } from '../../../../../shared/workspace/identity/workspace-scope'
import { towerEntryFactKey, type TowerEntryFact } from './tower-entry-facts'
import { towerBotKey } from './tower-keys'
import { towerSeenEndedTurn, towerSessionStatus } from './tower-status'
import { sortTowerSessionRows, type TowerSessionRow } from './tower-sessions'
import {
  NO_TOWER_NATIVE_QUESTIONS,
  towerNativeQuestionKey,
  towerPendingQuestion
} from './tower-native-questions'

/** One member session of a room or thread, with the card its work shows on. */
export type TowerRoomSession = {
  group: BotGroup
  /** The thread's id; null for the group's own room. */
  threadId: string | null
  botId: string
  sessionId: string
  card: DashboardCard
}

/** A member session has no tab of its own: it runs in the member bot's home folder, so its card is found by session id and bot/group workspace. */
export function towerRoomSessions(
  groups: readonly BotGroup[],
  cards: readonly DashboardCard[],
  botsByRef?: ReadonlyMap<string, Pick<Bot, 'folderWorkspaceId'>>
): TowerRoomSession[] {
  return groups.flatMap((group) => {
    const groupWorktreeId = folderWorkspaceKey(group.folderWorkspaceId)
    const rooms = [
      { threadId: null, members: group.members },
      ...(group.threads ?? []).map((thread) => ({ threadId: thread.id, members: thread.members }))
    ]
    return rooms.flatMap(({ threadId, members }) =>
      members.flatMap((member): TowerRoomSession[] => {
        const paneKey = chatPaneKey(member.sessionId)
        const bot = botsByRef?.get(towerBotKey(group.hostId, member.botId))
        const botWorktreeId = bot ? folderWorkspaceKey(bot.folderWorkspaceId) : null
        const card = cards.find(
          (c) =>
            c.paneKey === paneKey &&
            (c.worktreeId === botWorktreeId || c.worktreeId === groupWorktreeId) &&
            (!c.executionHostId || c.executionHostId === group.hostId)
        )
        return card
          ? [{ group, threadId, botId: member.botId, sessionId: member.sessionId, card }]
          : []
      })
    )
  })
}

/** What opens the room or thread that holds a session, by the id its row has. */
export const towerRoomSessionId = (entry: TowerRoomSession): string =>
  JSON.stringify(['room', entry.group.hostId, entry.threadId ?? entry.group.id, entry.sessionId])

/**
 * Rows for the member sessions of rooms and threads, so a question a member is asked reaches its person
 * whether or not the member's own tab is open. A session already in `existing` (a tab of its own) is not added twice.
 */
export function buildTowerRoomRows(
  entries: readonly TowerRoomSession[],
  facts: ReadonlyMap<string, TowerEntryFact>,
  existing: readonly TowerSessionRow[],
  nativeQuestions: ReadonlyMap<string, string> = NO_TOWER_NATIVE_QUESTIONS,
  t?: Translate
): TowerSessionRow[] {
  const rows = entries.flatMap((entry): TowerSessionRow[] => {
    const { group, card, sessionId } = entry
    const groupWorktreeId = folderWorkspaceKey(group.folderWorkspaceId)
    if (
      existing.some(
        (row) =>
          row.hostId === group.hostId &&
          row.entityId === sessionId &&
          (row.worktreeId === card.worktreeId || row.worktreeId === groupWorktreeId)
      )
    ) {
      return []
    }
    const fact = facts.get(towerEntryFactKey(group.hostId, card.paneKey))
    const groupTitle = botGroupDisplayName(group, t)
    return [
      {
        view: {
          id: towerRoomSessionId(entry),
          title: card.conversationName?.trim() || card.task?.trim() || groupTitle,
          kind: 'chat',
          origin: 'group',
          homeChat: false,
          status: towerSessionStatus({
            card,
            launchOutcome: null,
            pendingInputOrApproval: fact?.pendingInputOrApproval ?? false
          }),
          workspace: groupTitle,
          model: fact?.model ?? null,
          pendingQuestion: towerPendingQuestion(
            card,
            nativeQuestions.get(towerNativeQuestionKey(group.hostId, chatPaneKey(sessionId)))
          ),
          updatedAt: card.statusUpdatedAt || card.finishedAt || card.stateChangedAt || null,
          active: false
        },
        sessionKey: chatPaneKey(sessionId),
        hostId: group.hostId,
        worktreeId: card.worktreeId,
        agent: card.agentType === 'unknown' ? 'claude' : card.agentType,
        task: card.task?.trim() || null,
        endedTurn: towerSeenEndedTurn(card),
        finishedAt: card.finishedAt ?? null,
        paneKey: card.paneKey,
        entityId: sessionId,
        parentPaneKey: card.parentPaneKey ?? null,
        dispatchId: fact?.dispatchId ?? null,
        hasCard: true
      }
    ]
  })
  return sortTowerSessionRows(rows)
}
