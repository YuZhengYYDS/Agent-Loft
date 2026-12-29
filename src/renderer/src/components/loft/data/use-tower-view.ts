import { useEffect, useMemo, useState } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { botRefKey } from '@/lib/bot-hosts'
import { useBotHostLabels } from '@/components/bots/use-bot-host-label'
import { useBotPurposes } from '@/components/bots/use-bot-purposes'
import { useBotActivityRead } from '@/components/bots/use-bot-activity'
import { useBotGroups } from '@/lib/bot-group-list'
import { useBotsEnabled } from '@/lib/bot-catalog'
import { botAgentLabel } from '@/components/bots/bot-presentation'
import { createNonSecureContextUuid } from '../../../../../shared/identifiers/non-secure-context-uuid'
import { formatAgentTypeLabel } from '../../../../../shared/agent-status/presentation/agent-type-label'
import { isBotAgent, type Bot } from '../../../../../shared/bot-types'
import { botTemplate } from '../../../../../shared/bots/bot-templates'
import { botTemplateText } from '../../../../../shared/bots/bot-template-text'
import { reuseEqualJson } from '../../../../../shared/reuse-equal-json'
import { folderWorkspaceKey } from '../../../../../shared/workspace/identity/workspace-scope'
import { formatTowerEmployeeNo } from '../../../../../shared/tower/tower-employee-no'
import { planTowerFloors } from '../../../../../shared/tower/tower-floor-plan'
import { towerPersonMascotId } from '../../../../../shared/tower/tower-person-fallback'
import type { TowerCollabSubscribe, TowerActions, TowerView } from '../tower-view-contract'
import { openBotHome } from '@/lib/bot-home-open'
import { useOfficeProjection, revealSession } from '../office-state'
import { getTowerBridge } from './tower-bridge'
import { towerBotKey, towerHomeKey } from './tower-keys'
import { findSessionCandidate, pickHomePlace } from './tower-candidates'
import { createTowerActions } from './tower-actions'
import { towerBotHostsSettled } from './tower-bot-listings'
import { readTowerLatest, publishTowerLatest } from './tower-latest'
import { buildTowerSessionRows, sortTowerSessionRows } from './tower-sessions'
import { buildTowerCardRows, towerTablessCardSessions } from './tower-card-rows'
import { buildTowerRoomRows, towerRoomSessionId, towerRoomSessions } from './tower-room-rows'
import { useLiveDashboardSnapshot } from '@/components/dashboard/snapshot/useLiveDashboardSnapshot'
import { openBotGroup } from '@/lib/bot-group-catalog'
import { towerItemFacts } from './tower-item-facts'
import { buildCommanderBoard } from './tower-tasks'
import { buildTowerViewParts, NOT_READY_TOWER_VIEW, unreadyTowerView } from './tower-view-build'
import { useTowerBotItems } from './use-tower-bot-items'
import { useTowerBots } from './use-tower-bot-sync'
import { useTowerCollabLog } from './use-tower-collab-log'
import { useTowerEntryFacts } from './use-tower-entry-facts'
import { useTowerNativeQuestions } from './use-tower-native-questions'
import { useTowerState } from './use-tower-state'

const NO_MEMBER_TASKS: never[] = []

function agentLabel(agent: string): string {
  return isBotAgent(agent) ? botAgentLabel(agent) : formatAgentTypeLabel(agent)
}

/** The office as one value: tower state, the bot catalog, sessions and live status, shared where unchanged. */
export function useTowerView(): TowerView {
  const bridge = getTowerBridge()
  const t = useTranslate()
  const { state, error, retry, retries } = useTowerState(bridge)
  const botsEnabled = useBotsEnabled()
  const hostsSnap = useTowerBots(bridge, botsEnabled, { state, retries }, true)
  const bots = useMemo(() => hostsSnap.hosts.flatMap((host) => host.bots), [hostsSnap])
  const botsByRef = useMemo(() => new Map(bots.map((bot) => [botRefKey(bot), bot])), [bots])
  const projection = useOfficeProjection()
  const groups = useBotGroups(botsEnabled)
  const snapshot = useLiveDashboardSnapshot()
  const roomEntries = useMemo(
    () => towerRoomSessions(groups, snapshot.cards, botsByRef),
    [groups, snapshot.cards, botsByRef]
  )
  const cardEntries = useMemo(
    () => towerTablessCardSessions(snapshot.cards, projection.rows, roomEntries, bots),
    [snapshot.cards, projection.rows, roomEntries, bots]
  )
  const paneKeys = useMemo(
    () => [
      ...projection.rows.flatMap((row) => (row.card ? [row.card.paneKey] : [])),
      ...roomEntries.map((entry) => entry.card.paneKey),
      ...cardEntries.map((entry) => entry.card.paneKey)
    ],
    [projection.rows, roomEntries, cardEntries]
  )
  const facts = useTowerEntryFacts(paneKeys)
  const nativeQuestions = useTowerNativeQuestions(projection.rows, roomEntries, cardEntries)
  const sessionRows = useMemo(() => {
    const own = buildTowerSessionRows(projection.rows, facts, nativeQuestions)
    return sortTowerSessionRows([
      ...own,
      ...buildTowerRoomRows(roomEntries, facts, own, nativeQuestions, t),
      ...buildTowerCardRows(cardEntries, facts, nativeQuestions)
    ])
  }, [projection.rows, roomEntries, cardEntries, facts, nativeQuestions, t])
  const specialties = useBotPurposes(botsEnabled)
  const hostLabels = useBotHostLabels(hostsSnap.hosts.map((host) => host.hostId))
  const offlineHosts = useMemo(
    () =>
      new Set<string>(
        hostsSnap.hosts.filter((host) => host.state === 'offline').map((h) => h.hostId)
      ),
    [hostsSnap]
  )
  const labelsByHost = useMemo(() => new Map<string, string>(hostLabels), [hostLabels])

  const commanderBot = useMemo((): Bot | null => {
    const commander = state?.members.find((m) => m.memberId === state.commanderMemberId)
    return commander?.source.kind === 'bot' && commander.presence === 'active'
      ? (botsByRef.get(towerBotKey(commander.source.hostId, commander.source.botId)) ?? null)
      : null
  }, [state, botsByRef])
  const activity = useBotActivityRead(commanderBot)
  const memberBots = useMemo(
    () =>
      (state?.members ?? []).flatMap((member) => {
        const found =
          member.presence === 'active' && member.source.kind === 'bot'
            ? botsByRef.get(towerBotKey(member.source.hostId, member.source.botId))
            : undefined
        return found ? [found] : []
      }),
    [state, botsByRef]
  )
  const itemsByBot = useTowerBotItems(
    memberBots,
    commanderBot ? botRefKey(commanderBot) : undefined
  )
  const items = commanderBot ? (itemsByBot.get(botRefKey(commanderBot)) ?? null) : null
  const events = useTowerCollabLog(bridge)

  const ready = state !== null && towerBotHostsSettled(hostsSnap)
  const parts = useMemo(() => {
    if (!state || !ready) {
      return { view: unreadyTowerView(error, botsEnabled), places: new Map<string, string[]>() }
    }
    const botMembers = new Map<string, string>()
    const homeMembers = new Map<string, string>()
    for (const member of state.members) {
      if (member.presence !== 'active' || member.source.kind !== 'bot') {
        continue
      }
      const key = towerBotKey(member.source.hostId, member.source.botId)
      botMembers.set(key, member.memberId)
      const bot = botsByRef.get(key)
      if (bot) {
        homeMembers.set(
          towerHomeKey(bot.hostId, folderWorkspaceKey(bot.folderWorkspaceId)),
          member.memberId
        )
      }
    }
    // A snoozed item hides until its time; this read is as of the render that rebuilds the view.
    // oxlint-disable-next-line react/purity
    const now = Date.now()
    const commanderHost: string = commanderBot?.hostId ?? ''
    const board = buildCommanderBoard({
      commanderHostId: commanderHost,
      activity,
      items,
      events,
      owners: {
        botMember: (botId) => botMembers.get(towerBotKey(commanderHost, botId)) ?? null,
        workspaceMember: (hostId, worktreeId) =>
          homeMembers.get(towerHomeKey(hostId ?? commanderHost, worktreeId)) ?? null
      }
    })
    const boardTasks = [
      ...(board.coordinating ?? []),
      ...(board.subtasks ?? []),
      ...(board.completed ?? []),
      ...(board.failed ?? [])
    ]
    const next = buildTowerViewParts({
      ready: true,
      botsEnabled,
      state,
      plan: planTowerFloors(state),
      botsByRef,
      bots,
      sessionRows,
      groups,
      board,
      deps: {
        hostOffline: (hostId) => offlineHosts.has(hostId),
        hostLabel: (hostId) => labelsByHost.get(hostId) ?? null,
        specialties,
        templateTitle: (id) => {
          const template = botTemplate(id)
          return template ? botTemplateText(template.name, t) : null
        },
        agentLabel,
        formatEmployeeNo: formatTowerEmployeeNo,
        personMascotId: towerPersonMascotId,
        itemFacts: (botKey) => towerItemFacts(itemsByBot.get(botKey), now),
        extraTasks: (memberId) =>
          memberId === state.commanderMemberId
            ? (board.dispatches ?? NO_MEMBER_TASKS)
            : boardTasks.filter((task) => task.assigneeMemberId === memberId)
      }
    })
    return next
  }, [
    state,
    ready,
    error,
    botsEnabled,
    botsByRef,
    bots,
    sessionRows,
    offlineHosts,
    labelsByHost,
    specialties,
    commanderBot,
    activity,
    items,
    itemsByBot,
    groups,
    events,
    t
  ])
  const { places } = parts
  // Members whose view did not change keep their object, so only the changed one re-renders.
  const [shown, setShown] = useState<TowerView>(NOT_READY_TOWER_VIEW)
  const view = useMemo(() => reuseEqualJson(shown, parts.view), [shown, parts.view])
  if (view !== shown) {
    // Kept as state, so the next view is compared with the one handed out last.
    setShown(view)
  }

  const { targets } = projection
  useEffect(
    () =>
      publishTowerLatest({
        view,
        botsByRef,
        places,
        sessionRows,
        retry,
        openTarget: (id) => {
          const target = targets.get(id)
          if (target) {
            return revealSession(target)
          }
          const room = roomEntries.find((entry) => towerRoomSessionId(entry) === id)
          if (!room) {
            return false
          }
          // The room opens (or its tab is shown) asynchronously; a room that cannot open has told the person itself.
          openBotGroup(room.group, room.threadId ?? undefined).catch(() => {})
          return true
        }
      }),
    [view, botsByRef, places, sessionRows, targets, roomEntries, retry]
  )
  return view
}

/** Actions need a mounted useTowerView, whose newest view they read when called. */
export function useTowerActions(): TowerActions {
  return useMemo(
    () =>
      createTowerActions({
        bridge: getTowerBridge,
        openSession: (id) => readTowerLatest()?.openTarget(id) ?? false,
        openHome: (memberId) => {
          const latest = readTowerLatest()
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
        },
        botName: (ref) =>
          readTowerLatest()?.botsByRef.get(towerBotKey(ref.hostId, ref.botId))?.name ?? null,
        sessionCandidate: (session) => {
          const latest = readTowerLatest()
          return latest ? findSessionCandidate(latest.view.candidates, session) : null
        },
        sessionPlaces: (session) =>
          readTowerLatest()?.places.get(towerHomeKey(session.hostId, session.sessionKey)),
        newId: () => createNonSecureContextUuid(),
        retry: () => readTowerLatest()?.retry()
      }),
    []
  )
}

const subscribeCollab: TowerCollabSubscribe = (listener) =>
  getTowerBridge()?.onCollabEvent(listener) ?? (() => {})

/** Real collaboration events only; with no bridge the unsubscribe does nothing. */
export function useTowerCollabEvents(): TowerCollabSubscribe {
  return subscribeCollab
}
