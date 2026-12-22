import { useCallback, useMemo } from 'react'
import { revealDashboardAgent } from '@/components/dashboard/navigation/reveal-dashboard-agent'
import { useLiveDashboardSnapshot } from '@/components/dashboard/snapshot/useLiveDashboardSnapshot'
import { useBots, useBotsEnabled } from '@/lib/bot-catalog'
import { useAppStore } from '@/store'
import { useShallow } from '@/store/shallow'
import type { AppState } from '@/store/types'
import { selectFrontTab } from '@/store/slices/tabs/active-tab-selection'
import { useAppStoreEntry, useAppStoreFields, useAppStoreKey } from '@/store/use-app-store-keys'
import { layoutContainsLeafId } from '../../../../shared/workspace-layout/terminal-topology/terminal-pane-tree'
import { projectOfficeSessions, type OfficeTarget, type OfficeSession } from './office-state-model'

export type { OfficeSession } from './office-state-model'

export function revealSession(target: OfficeTarget): boolean {
  const state = useAppStore.getState()
  const tab = state.unifiedTabsByWorktree[target.worktreeId]?.find(
    (tab) =>
      tab.id === target.ownerTabId &&
      tab.entityId === target.entityId &&
      tab.contentType === target.contentType &&
      (!tab.executionHostId || tab.executionHostId === target.executionHostId)
  )
  if (!tab) {
    return false
  }
  const layout = state.terminalLayoutsByTabId[target.tabId]
  if (target.leafId && layout?.root && !layoutContainsLeafId(layout.root, target.leafId)) {
    return false
  }
  return revealDashboardAgent(target)
}

export function useOfficeProjection(): ReturnType<typeof projectOfficeSessions> {
  const snapshot = useLiveDashboardSnapshot()
  const botsEnabled = useBotsEnabled()
  const bots = useBots(botsEnabled)
  const tabs = useAppStoreKey(
    'unifiedTabsByWorktree',
    useShallow((owners: AppState['unifiedTabsByWorktree']) =>
      Object.values(owners).flatMap((tabs) =>
        tabs.filter((tab) => tab.contentType === 'agent-session' || tab.contentType === 'terminal')
      )
    )
  )
  const launches = useAppStoreKey(
    'tabsByWorktree',
    useShallow((owners: AppState['tabsByWorktree']) =>
      Object.values(owners).flatMap((tabs) => tabs.filter((tab) => tab.launchAgent))
    )
  )
  const front = useAppStoreFields(
    [
      'activeView',
      'activeWorkspaceKey',
      'activeWorktreeId',
      'activeGroupIdByWorktree',
      'groupsByWorktree',
      'unifiedTabsByWorktree'
    ],
    selectFrontTab
  )
  const activeLeafId = useAppStoreEntry(
    'terminalLayoutsByTabId',
    front?.contentType === 'terminal' ? front.entityId : null
  )?.activeLeafId
  return useMemo(
    () => projectOfficeSessions({ snapshot, bots, tabs, launches, front, activeLeafId }),
    [snapshot, bots, tabs, launches, front, activeLeafId]
  )
}

export function useOfficeSessions(): {
  sessions: OfficeSession[]
  openSession: (id: string) => boolean
} {
  const { sessions, targets } = useOfficeProjection()
  const openSession = useCallback(
    (id: string) => {
      const target = targets.get(id)
      return target ? revealSession(target) : false
    },
    [targets]
  )
  return { sessions, openSession }
}
