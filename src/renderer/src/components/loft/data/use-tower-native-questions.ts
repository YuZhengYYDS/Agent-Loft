import { useCallback, useEffect, useMemo } from 'react'
import { getStructuredAgentSessionStatusFeed } from '@/runtime/native-chat/status/structured-agent-session-status-feed'
import { structuredAgentSessionTargetForHost } from '@/runtime/native-chat/session-ownership/structured-agent-session-owner'
import {
  useAppStateViewActive,
  useAppViewExternalStore
} from '@/store/retained-views/app-state-view'
import { chatPaneKey } from '../../../../../shared/agent-session/view/chat-pane-address'
import type { OfficeRow } from '../office-state-model'
import {
  NO_TOWER_NATIVE_QUESTIONS,
  towerNativeQuestion,
  towerNativeQuestionKey
} from './tower-native-questions'
import type { TowerCardSession } from './tower-card-rows'
import type { TowerRoomSession } from './tower-room-rows'

/** Native chats' awaited question text by pane key, read from their hosts' status feeds. */
export function useTowerNativeQuestions(
  rows: readonly OfficeRow[],
  rooms: readonly TowerRoomSession[],
  extraCards: readonly TowerCardSession[] = []
): ReadonlyMap<string, string> {
  const joined = JSON.stringify([
    ...rows.flatMap((row) =>
      row.target.contentType === 'agent-session'
        ? [[chatPaneKey(row.tab.entityId), row.target.executionHostId ?? '', row.tab.entityId]]
        : []
    ),
    ...rooms.map((room) => [chatPaneKey(room.sessionId), room.group.hostId, room.sessionId]),
    ...extraCards.flatMap((entry) =>
      entry.chatSessionId ? [[entry.card.paneKey, entry.hostId, entry.chatSessionId]] : []
    )
  ])
  const watched = useMemo(() => {
    const parsed: [string, string, string][] = JSON.parse(joined)
    return parsed.flatMap(([paneKey, hostId, sessionId]) => {
      const target = structuredAgentSessionTargetForHost(hostId)
      return target
        ? [{ paneKey, hostId, sessionId, feed: getStructuredAgentSessionStatusFeed(target) }]
        : []
    })
  }, [joined])
  const feeds = useMemo(() => [...new Set(watched.map((chat) => chat.feed))], [watched])
  const viewActive = useAppStateViewActive()
  useEffect(() => {
    if (!viewActive) {
      return undefined
    }
    const releases = feeds.map((feed) => feed.activate())
    return () => releases.forEach((release) => release())
  }, [viewActive, feeds])
  const subscribe = useCallback(
    (listener: () => void) => {
      const stops = feeds.map((feed) => feed.subscribe(() => listener()))
      return () => stops.forEach((stop) => stop())
    },
    [feeds]
  )
  const packed = useAppViewExternalStore(subscribe, () =>
    JSON.stringify(
      watched.flatMap(({ paneKey, hostId, sessionId, feed }) => {
        const text = towerNativeQuestion(feed.getSnapshot().get(sessionId))
        return text ? [[towerNativeQuestionKey(hostId, paneKey), text]] : []
      })
    )
  )
  return useMemo(() => {
    const entries: [string, string][] = JSON.parse(packed)
    return entries.length ? new Map(entries) : NO_TOWER_NATIVE_QUESTIONS
  }, [packed])
}
