import {
  dashboardCardDisplayState,
  type DashboardCard
} from '../../../../../shared/agent-status/presentation/dashboard-snapshot'
import {
  TOWER_STATUS_PRIORITY,
  type TowerStatus
} from '../../../../../shared/tower/tower-status-contract'

export type TowerSessionEvidence = {
  card:
    | Pick<DashboardCard, 'bucket' | 'dotState' | 'workingMode' | 'unseen' | 'verdict'>
    | undefined
  /** TerminalTab.agentLaunchPane.outcome.kind; read only while no card exists. */
  launchOutcome: 'not-started' | 'unconfirmed' | null
  /** AgentStatusEntry.orchestration.attention.categories holds 'input' or 'approval'. */
  pendingInputOrApproval: boolean
}

/** One session's status; every branch names the field it reads (spec §6). */
export function towerSessionStatus(e: TowerSessionEvidence): TowerStatus {
  const { card } = e
  if (!card) {
    // No card: only the launch outcome on the terminal tab says anything.
    if (e.launchOutcome === 'not-started') {
      return 'failed'
    }
    if (e.launchOutcome === 'unconfirmed') {
      return 'waiting'
    }
    return e.pendingInputOrApproval ? 'needs-input' : 'idle'
  }
  // card.bucket === 'attention' (dotState blocked or waiting), or orchestration attention input/approval.
  if (card.bucket === 'attention' || e.pendingInputOrApproval) {
    return 'needs-input'
  }
  switch (dashboardCardDisplayState(card)) {
    case 'working':
      // card.dotState 'working' without workingMode 'monitoring'.
      return 'running'
    case 'monitoring':
      // card.workingMode 'monitoring'.
      return 'waiting'
    case 'unconfirmed':
      // card.verdict 'unconfirmed': the turn ended with no proven outcome.
      return 'waiting'
    case 'failed':
      // card.verdict 'failed' (failure or interruption outcome).
      return 'failed'
    case 'interrupted':
      // card.verdict 'interrupted' (cancellation or supersession).
      return 'cancelled'
    case 'done':
      // card.dotState 'done' while card.unseen; once seen the card reads 'idle'.
      return 'completed'
    case 'blocked':
    case 'waiting':
      return 'needs-input'
    case 'idle':
      return 'idle'
  }
}

/** A session in one of these is on a request now; only such a session names a current task. */
export const TOWER_IN_PROGRESS_STATUSES: readonly TowerStatus[] = [
  'running',
  'thinking',
  'reviewing',
  'waiting',
  'needs-input'
]

export type TowerEndedTurn = { state: 'completed'; at: number | null }

/**
 * The turn a card still reports once its owner has seen the result and the status reads idle:
 * card.dotState 'done' with no verdict, ended at card.finishedAt. Null when the card states no ended turn.
 */
export function towerSeenEndedTurn(
  card: Pick<DashboardCard, 'dotState' | 'unseen' | 'verdict' | 'finishedAt'> | undefined
): TowerEndedTurn | null {
  return card && card.dotState === 'done' && !card.unseen && !card.verdict
    ? { state: 'completed', at: card.finishedAt }
    : null
}

/** The highest TOWER_STATUS_PRIORITY among `statuses`; idle for none. */
export function mergeTowerStatuses(statuses: readonly TowerStatus[]): TowerStatus {
  for (const status of TOWER_STATUS_PRIORITY) {
    if (statuses.includes(status)) {
      return status
    }
  }
  return 'idle'
}

export type TowerMemberStatusInput = {
  /** readBotHostState(hostId) === 'offline': the only source of offline. */
  hostOffline: boolean
  sessionStatuses: readonly TowerStatus[]
  /** An item of this bot (bots.items.owner.list) is 'waiting'; false while that list is unread. */
  botItemWaiting: boolean
  /** An item of this bot is 'needs_you'; false while that list is unread. */
  botItemNeedsYou?: boolean
}

export function towerMemberStatus(input: TowerMemberStatusInput): TowerStatus {
  if (input.hostOffline) {
    return 'offline'
  }
  if (input.botItemNeedsYou) {
    return 'needs-input'
  }
  // A waiting item counts only while no session of the bot is running.
  const waitingItem = input.botItemWaiting && !input.sessionStatuses.includes('running')
  return mergeTowerStatuses(
    waitingItem ? [...input.sessionStatuses, 'waiting'] : input.sessionStatuses
  )
}
