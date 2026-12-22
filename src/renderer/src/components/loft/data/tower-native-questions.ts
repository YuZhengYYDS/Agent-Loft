import type { AgentSessionStatusSummary } from '../../../../../shared/agent-session/agent-session-wire'
import type { DashboardCard } from '../../../../../shared/agent-status/presentation/dashboard-snapshot'

/** A session is its host plus its pane key: two hosts can hold the same chat id. */
export function towerNativeQuestionKey(hostId: string, paneKey: string): string {
  return JSON.stringify([hostId, paneKey])
}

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
