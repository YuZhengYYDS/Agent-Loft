import { useMemo } from 'react'
import { useShallow } from '@/store/shallow'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import {
  packTowerEntryFact,
  towerEntryFact,
  towerEntryFactKey,
  towerEntryMatchesHost,
  unpackTowerEntryFact,
  type TowerEntryFact
} from './tower-entry-facts'

export type TowerEntryFactTarget = {
  hostId: string
  paneKey: string
}

/** Host-qualified facts of the named panes' status rows; a tool ping that changes none of them wakes no reader. */
export function useTowerEntryFacts(
  targets: readonly TowerEntryFactTarget[]
): ReadonlyMap<string, TowerEntryFact> {
  const joined = JSON.stringify(targets.map((target) => [target.hostId, target.paneKey] as const))
  const parsed = useMemo(() => {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: joined is produced by JSON.stringify on [string, string][] directly above.
    const pairs = JSON.parse(joined) as [string, string][]
    const unique = new Map<string, TowerEntryFactTarget>()
    const hostsByPane = new Map<string, Set<string>>()
    for (const [hostId, paneKey] of pairs) {
      const key = towerEntryFactKey(hostId, paneKey)
      if (!unique.has(key)) {
        unique.set(key, { hostId, paneKey })
      }
      const hosts = hostsByPane.get(paneKey) ?? new Set<string>()
      hosts.add(hostId)
      hostsByPane.set(paneKey, hosts)
    }
    return [...unique.entries()].map(
      ([key, target]) => [key, target, (hostsByPane.get(target.paneKey)?.size ?? 0) > 1] as const
    )
  }, [joined])
  const packed = useAppStoreKey(
    'agentStatusByPaneKey',
    useShallow((statuses) =>
      parsed.map(([, { hostId, paneKey }, sharedPane]) => {
        const entry = statuses.get(paneKey)
        return packTowerEntryFact(
          towerEntryMatchesHost(entry, hostId, { allowImplicitLocal: !sharedPane })
            ? towerEntryFact(entry)
            : null
        )
      })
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
