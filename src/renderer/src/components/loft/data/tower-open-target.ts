import { openBotSession } from '@/components/bots/bot-session-open'
import { revealDashboardAgent } from '@/components/dashboard/navigation/reveal-dashboard-agent'
import { openExistingStructuredSession } from '@/lib/agent-session/open/open-existing-structured-session'
import { openBotGroup } from '@/lib/bot-group-catalog'
import { openBotHome } from '@/lib/bot-home-open'
import { activateAndRevealWorkspace } from '@/lib/workspace/activation/worktree-activation'
import { structuredAgentSessionTargetForHost } from '@/runtime/native-chat/session-ownership/structured-agent-session-owner'
import type { Bot } from '../../../../../shared/bot-types'
import { parseExecutionHostId } from '../../../../../shared/execution-host/execution-host'
import { revealSession } from '../office-state'
import { pickHomePlace } from './tower-candidates'
import { openTowerCardSession, towerCardSessionId, type TowerCardSession } from './tower-card-rows'
import { towerBotKey } from './tower-keys'
import type { TowerLatest } from './tower-latest'
import { towerRoomSessionId, type TowerRoomSession } from './tower-room-rows'

type OfficeSessionTarget = Parameters<typeof revealSession>[0]

/** Route a Pixel Office session click to its tab, group room, or tabless dashboard card. */
export function openTowerTarget(
  id: string,
  targets: ReadonlyMap<string, OfficeSessionTarget>,
  roomEntries: readonly TowerRoomSession[],
  cardEntries: readonly TowerCardSession[],
  bots: readonly Bot[]
): boolean {
  const target = targets.get(id)
  if (target) {
    return revealSession(target)
  }
  const room = roomEntries.find((entry) => towerRoomSessionId(entry) === id)
  if (room) {
    // The room opens (or its tab is shown) asynchronously; a room that cannot open has told the person itself.
    openBotGroup(room.group, room.threadId ?? undefined).catch(() => {})
    return true
  }
  const extra = cardEntries.find((entry) => towerCardSessionId(entry) === id)
  return extra
    ? openTowerCardSession(extra, bots, {
        openBotHome,
        openBotSession: (bot, sessionId) => {
          openBotSession(bot, sessionId)
          return true
        },
        revealCard: (card, chatSessionId) =>
          revealDashboardAgent({
            repoId: card.repoId,
            worktreeId: card.worktreeId,
            executionHostId: card.executionHostId,
            tabId: card.tabId,
            leafId: card.leafId,
            ...(chatSessionId ? { sessionId: chatSessionId } : {})
          }),
        openChatSession: ({ hostId, worktreeId, sessionId }) => {
          const executionHostId = parseExecutionHostId(hostId)?.id
          const hostTarget = structuredAgentSessionTargetForHost(hostId)
          if (!hostTarget) {
            return (
              activateAndRevealWorkspace(
                worktreeId,
                executionHostId ? { executionHostId } : undefined
              ) !== false
            )
          }
          if (
            activateAndRevealWorkspace(worktreeId, {
              ...(executionHostId ? { executionHostId } : {}),
              providesInitialSurface: true
            }) === false
          ) {
            return false
          }
          void openExistingStructuredSession(
            { workspaceId: worktreeId, sessionId },
            { target: hostTarget, present: () => {} }
          ).catch(() => {})
          return true
        },
        activateWorkspace: (worktreeId, executionHostId) =>
          activateAndRevealWorkspace(
            worktreeId,
            executionHostId ? { executionHostId } : undefined
          ) !== false
      })
    : false
}

/** Open a Pixel Office resident's Home chat or primary session place. */
export function openTowerMemberHome(latest: TowerLatest | null, memberId: string): boolean {
  const member = latest?.view.members.find((m) => m.memberId === memberId)
  if (!latest || !member) {
    return false
  }
  if (member.source.kind === 'bot') {
    const bot = latest.botsByRef.get(towerBotKey(member.source.hostId, member.source.botId))
    return bot ? openBotHome(bot) : false
  }
  // Open in several places, a session has no first one: the recorded place, else the only live one.
  const places = member.sessions.flatMap((session) => {
    const row = latest.sessionRows.find((r) => r.view.id === session.id)
    return row && session.origin === 'home'
      ? [
          {
            id: session.id,
            worktreeId: row.worktreeId,
            status: row.view.status,
            hasCard: row.hasCard
          }
        ]
      : []
  })
  const recorded = member.source.kind === 'session' ? member.source.worktreeId : ''
  const place = pickHomePlace(places, recorded)
  return place ? latest.openTarget(place.id) : false
}
