import type { AgentSessionStatusSummary } from '../../../../../shared/agent-session/agent-session-wire'
import type { DashboardCard } from '../../../../../shared/agent-status/presentation/dashboard-snapshot'

export const NO_TOWER_NATIVE_QUESTIONS: ReadonlyMap<string, string> = new Map()

/** The question a native chat's host says it waits on; status rows carry no text for it, so askSummary stays empty. */
export function towerNativeQuestion(
  summary: Pick<AgentSessionStatusSummary, 'status' | 'awaitsBlockingQuestion'> | undefined
): string | null {
  return summary?.status === 'attention'
    ? summary.awaitsBlockingQuestion?.text.trim() || null
    : null
}

export function towerPendingQuestion(
  card: Pick<DashboardCard, 'bucket' | 'askSummary'> | undefined,
  nativeQuestion: string | undefined
): string | null {
  return card?.bucket === 'attention' ? card.askSummary || nativeQuestion || null : null
}
