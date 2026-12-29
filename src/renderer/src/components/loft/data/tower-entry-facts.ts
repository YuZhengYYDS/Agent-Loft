import type { AgentStatusEntry } from '../../../../../shared/agent-status/contracts/agent-status-types'
import {
  getConnectionExecutionHostId,
  LOCAL_EXECUTION_HOST_ID,
  normalizeExecutionHostId,
  parseExecutionHostId
} from '../../../../../shared/execution-host/execution-host'
import { getPtyExecutionHost } from '../../../../../shared/terminal/pty/lifecycle/terminal-execution-host'

/** The few AgentStatusEntry fields the tower reads, as primitives so a selector can compare them cheaply. */
export type TowerEntryFact = {
  model: string | null
  /** orchestration.attention.categories holds 'input' or 'approval'. */
  pendingInputOrApproval: boolean
  dispatchId: string | null
  dispatchStatus: string | null
  taskTitle: string | null
}

/** Host-qualified lookup key so two hosts sharing a paneKey never mirror facts across hosts. */
export function towerEntryFactKey(hostId: string, paneKey: string): string {
  return JSON.stringify([hostId, paneKey])
}

export function towerEntryMatchesHost(
  entry: Pick<AgentStatusEntry, 'connectionId' | 'terminalHandle'> | undefined,
  hostId: string,
  options?: { allowImplicitLocal?: boolean }
): boolean {
  if (!entry || !hostId) {
    return false
  }
  const ptyHost = getPtyExecutionHost(entry.terminalHandle)
  if (ptyHost) {
    return ptyHost === hostId
  }
  if (entry.connectionId === null) {
    return hostId === LOCAL_EXECUTION_HOST_ID
  }
  if (entry.connectionId === undefined) {
    return options?.allowImplicitLocal !== false && hostId === LOCAL_EXECUTION_HOST_ID
  }
  const normalized = normalizeExecutionHostId(entry.connectionId)
  if (normalized) {
    return normalized === hostId
  }
  const parsedTarget = parseExecutionHostId(hostId)
  if (parsedTarget?.kind === 'runtime') {
    return parsedTarget.environmentId === entry.connectionId
  }
  return getConnectionExecutionHostId(entry.connectionId) === hostId
}

export function towerEntryFact(entry: AgentStatusEntry | undefined): TowerEntryFact | null {
  if (!entry) {
    return null
  }
  const categories = entry.orchestration?.attention?.categories ?? []
  return {
    model: entry.model?.trim() || null,
    pendingInputOrApproval: categories.includes('input') || categories.includes('approval'),
    dispatchId: entry.orchestration?.dispatchId ?? null,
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
