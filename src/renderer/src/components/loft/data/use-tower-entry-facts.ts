import { useMemo } from 'react'
import { useShallow } from '@/store/shallow'
import { useAppStoreFields } from '@/store/use-app-store-keys'
import { createStorePairedHubBindingLookup } from '@/components/dashboard/snapshot/paired-hub-host-binding'
import type { DashboardWorkspaceState } from '@/components/dashboard/snapshot/dashboard-snapshot-workspaces'
import type { AgentStatusEntry } from '../../../../../shared/agent-status/contracts/agent-status-types'
import type { Tab } from '../../../../../shared/workspace-layout/tab-groups/tab-types'
import {
  packTowerEntryFact,
  resolveTowerEntryTabHost,
  towerEntryFact,
  towerEntryFactKey,
  towerEntryMatchesHost,
  unpackTowerEntryFact,
  type TowerEntryFact
} from './tower-entry-facts'

export type TowerEntryFactTarget = {
  hostId: string
  paneKey: string
  /** Set when the target comes from an explicitly host-verified tab or snapshot row. */
  verifiedHost?: boolean
  tabId?: string
  worktreeId?: string
}

/** Pure selector helper so remote native-status fact resolution can be tested without mounting hooks. */
export function selectTowerEntryFacts(
  targets: readonly TowerEntryFactTarget[],
  statuses: ReadonlyMap<string, AgentStatusEntry>,
  unifiedTabsByWorktree?: Readonly<Record<string, readonly Tab[]>>,
  workspaceState?: DashboardWorkspaceState
): Map<string, TowerEntryFact> {
  const unique = new Map<string, TowerEntryFactTarget>()
  const hostsByPane = new Map<string, Set<string>>()
  for (const target of targets) {
    const key = towerEntryFactKey(target.hostId, target.paneKey)
    if (!unique.has(key)) {
      unique.set(key, target)
    }
    const hosts = hostsByPane.get(target.paneKey) ?? new Set<string>()
    hosts.add(target.hostId)
    hostsByPane.set(target.paneKey, hosts)
  }
  const facts = new Map<string, TowerEntryFact>()
  const lookupBinding = createStorePairedHubBindingLookup(workspaceState)
  for (const [key, target] of unique) {
    const entry = statuses.get(target.paneKey)
    const hosts = [...(hostsByPane.get(target.paneKey) ?? [])]
    const sharedPane = hosts.length > 1
    const { exact: tabHosts, fallback: fallbackTabHost } = resolveTowerEntryTabHost(
      unifiedTabsByWorktree,
      target.paneKey,
      entry,
      {
        tabId: target.tabId,
        worktreeId: target.worktreeId
      }
    )
    const worktreeId = target.worktreeId ?? entry?.worktreeId
    const pairedHubBinding = lookupBinding(worktreeId, target.hostId)
    const matched = towerEntryMatchesHost(entry, target.hostId, {
      allowImplicitLocal: !sharedPane,
      verifiedHostId: target.verifiedHost && !sharedPane ? target.hostId : null,
      tabHostIds: tabHosts,
      fallbackTabHostId: fallbackTabHost,
      candidateHostIds: hosts,
      pairedHubBinding
    })
    const fact = matched ? towerEntryFact(entry) : null
    if (fact) {
      facts.set(key, fact)
    }
  }
  return facts
}

/** Host-qualified facts of the named panes' status rows; a tool ping that changes none of them wakes no reader. */
export function useTowerEntryFacts(
  targets: readonly TowerEntryFactTarget[]
): ReadonlyMap<string, TowerEntryFact> {
  const joined = JSON.stringify(
    targets.map((target) => [
      target.hostId,
      target.paneKey,
      target.verifiedHost === true,
      target.tabId ?? null,
      target.worktreeId ?? null
    ])
  )
  const parsed = useMemo(() => {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: joined is produced by JSON.stringify directly above.
    const tuples = JSON.parse(joined) as [string, string, boolean, string | null, string | null][]
    const unique = new Map<string, TowerEntryFactTarget>()
    const hostsByPane = new Map<string, Set<string>>()
    for (const [hostId, paneKey, verifiedHost, tabId, worktreeId] of tuples) {
      const key = towerEntryFactKey(hostId, paneKey)
      if (!unique.has(key)) {
        unique.set(key, {
          hostId,
          paneKey,
          ...(verifiedHost ? { verifiedHost: true } : {}),
          ...(tabId ? { tabId } : {}),
          ...(worktreeId ? { worktreeId } : {})
        })
      }
      const hosts = hostsByPane.get(paneKey) ?? new Set<string>()
      hosts.add(hostId)
      hostsByPane.set(paneKey, hosts)
    }
    return [...unique.entries()].map(
      ([key, target]) => [key, target, [...(hostsByPane.get(target.paneKey) ?? [])]] as const
    )
  }, [joined])
  const packed = useAppStoreFields(
    [
      'agentStatusByPaneKey',
      'unifiedTabsByWorktree',
      'repos',
      'worktreesByRepo',
      'folderWorkspaces',
      'projectGroups'
    ],
    useShallow(
      ({
        agentStatusByPaneKey,
        unifiedTabsByWorktree,
        repos,
        worktreesByRepo,
        folderWorkspaces,
        projectGroups
      }) => {
        const lookupBinding = createStorePairedHubBindingLookup({
          repos,
          worktreesByRepo,
          folderWorkspaces,
          projectGroups
        })
        return parsed.map(([, target, hosts]) => {
          const entry = agentStatusByPaneKey.get(target.paneKey)
          const sharedPane = hosts.length > 1
          const { exact: tabHosts, fallback: fallbackTabHost } = resolveTowerEntryTabHost(
            unifiedTabsByWorktree,
            target.paneKey,
            entry,
            {
              tabId: target.tabId,
              worktreeId: target.worktreeId
            }
          )
          const worktreeId = target.worktreeId ?? entry?.worktreeId
          const pairedHubBinding = lookupBinding(worktreeId, target.hostId)
          return packTowerEntryFact(
            towerEntryMatchesHost(entry, target.hostId, {
              allowImplicitLocal: !sharedPane,
              verifiedHostId: target.verifiedHost && !sharedPane ? target.hostId : null,
              tabHostIds: tabHosts,
              fallbackTabHostId: fallbackTabHost,
              candidateHostIds: hosts,
              pairedHubBinding
            })
              ? towerEntryFact(entry)
              : null
          )
        })
      }
    )
  )
  return useMemo(() => {
    const facts = new Map<string, TowerEntryFact>()
    parsed.forEach(([key], index) => {
      const fact = unpackTowerEntryFact(packed[index] ?? '')
      if (fact) {
        facts.set(key, fact)
      }
    })
    return facts
  }, [parsed, packed])
}
