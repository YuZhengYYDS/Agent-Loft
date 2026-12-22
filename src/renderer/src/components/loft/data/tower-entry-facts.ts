import type { AgentStatusEntry } from '../../../../../shared/agent-status/contracts/agent-status-types'

/** The few AgentStatusEntry fields the tower reads, as primitives so a selector can compare them cheaply. */
export type TowerEntryFact = {
  model: string | null
  /** orchestration.attention.categories holds 'input' or 'approval'. */
  pendingInputOrApproval: boolean
  dispatchStatus: string | null
  taskTitle: string | null
}

export function towerEntryFact(entry: AgentStatusEntry | undefined): TowerEntryFact | null {
  if (!entry) {
    return null
  }
  const categories = entry.orchestration?.attention?.categories ?? []
  return {
    model: entry.model?.trim() || null,
    pendingInputOrApproval: categories.includes('input') || categories.includes('approval'),
    dispatchStatus: entry.orchestration?.dispatchStatus ?? null,
    taskTitle: entry.orchestration?.taskTitle?.trim() || null
  }
}

export function packTowerEntryFact(fact: TowerEntryFact | null): string {
  return fact ? JSON.stringify(fact) : ''
}

export function unpackTowerEntryFact(packed: string): TowerEntryFact | null {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: packTowerEntryFact is the only writer of this string.
  return packed ? (JSON.parse(packed) as TowerEntryFact) : null
}
