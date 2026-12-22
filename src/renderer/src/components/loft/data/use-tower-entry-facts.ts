import { useMemo } from 'react'
import { useShallow } from '@/store/shallow'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import {
  packTowerEntryFact,
  towerEntryFact,
  unpackTowerEntryFact,
  type TowerEntryFact
} from './tower-entry-facts'

/** The tower's facts of the named panes' status rows; a tool ping that changes none of them wakes no reader. */
export function useTowerEntryFacts(
  paneKeys: readonly string[]
): ReadonlyMap<string, TowerEntryFact> {
  const joined = paneKeys.join('\n')
  const keys = useMemo(() => (joined ? joined.split('\n') : []), [joined])
  const packed = useAppStoreKey(
    'agentStatusByPaneKey',
    useShallow((statuses) =>
      keys.map((key) => packTowerEntryFact(towerEntryFact(statuses.get(key))))
    )
  )
  return useMemo(() => {
    const facts = new Map<string, TowerEntryFact>()
    keys.forEach((key, index) => {
      const fact = unpackTowerEntryFact(packed[index] ?? '')
      if (fact) {
        facts.set(key, fact)
      }
    })
    return facts
  }, [keys, packed])
}
