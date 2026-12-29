import { chatPaneKey } from '../../../../../shared/agent-session/view/chat-pane-address'
import {
  TOWER_STATUS_PRIORITY,
  type TowerStatus
} from '../../../../../shared/tower/tower-status-contract'
import type { TowerSessionView } from '../tower-view-contract'
import type { OfficeRow } from '../office-state-model'
import { towerEntryFactKey, type TowerEntryFact } from './tower-entry-facts'
import { towerSeenEndedTurn, towerSessionStatus, type TowerEndedTurn } from './tower-status'
import {
  NO_TOWER_NATIVE_QUESTIONS,
  towerNativeQuestionKey,
  towerPendingQuestion
} from './tower-native-questions'

/** A session of the office with what member assembly needs beside the view the shell draws. */
export type TowerSessionRow = {
  view: TowerSessionView
  /** Names the conversation or pane across tab moves: what a session member binds. */
  sessionKey: string
  hostId: string
  worktreeId: string
  agent: string
  task: string | null
  /** The last turn's outcome once its owner has seen it; view.status reads idle by then. */
  endedTurn: TowerEndedTurn | null
  /** card.finishedAt: when the last turn ended, the same before and after its owner has seen it. */
  finishedAt: number | null
  paneKey: string | null
  /** The tab's entity: a chat's session id, which a group names its members by. */
  entityId: string
  /** DashboardCard.parentPaneKey: the pane that started this one. */
  parentPaneKey: string | null
  /** AgentStatusEntry.orchestration.dispatchId: links a live worker session to its DB dispatch record. */
  dispatchId?: string | null
  /** AgentStatusEntry.orchestration.dispatchStatus: runtime-authoritative dispatch lifecycle status when known. */
  dispatchStatus?: string | null
  /** The dashboard has a status card for it, whatever its status. */
  hasCard: boolean
  /** Projected from a live DashboardCard with no local tab in this window. */
  tabless?: true
}

export function towerSessionKey(row: Pick<OfficeRow, 'tab' | 'target'>): string {
  // A chat's pane key survives its tab; a terminal pane is named by its tab entity and leaf.
  return row.target.contentType === 'agent-session'
    ? chatPaneKey(row.tab.entityId)
    : `${row.tab.entityId}:${row.target.leafId ?? ''}`
}

function rank(status: TowerStatus): number {
  const index = TOWER_STATUS_PRIORITY.indexOf(status)
  return index === -1 ? TOWER_STATUS_PRIORITY.length : index
}

export function buildTowerSessionRows(
  rows: readonly OfficeRow[],
  facts: ReadonlyMap<string, TowerEntryFact>,
  nativeQuestions: ReadonlyMap<string, string> = NO_TOWER_NATIVE_QUESTIONS
): TowerSessionRow[] {
  const built = rows.map((row): TowerSessionRow => {
    const { card, session, target } = row
    const sessionKey = towerSessionKey(row)
    const hostId = target.executionHostId ?? ''
    const fact = card ? facts.get(towerEntryFactKey(hostId, card.paneKey)) : undefined
    const outcome = row.terminal?.agentLaunchPane?.outcome?.kind
    const status = towerSessionStatus({
      card,
      launchOutcome: outcome === 'not-started' || outcome === 'unconfirmed' ? outcome : null,
      pendingInputOrApproval: fact?.pendingInputOrApproval ?? false
    })
    return {
      view: {
        id: session.id,
        title: session.title,
        kind: session.kind === 'terminal' ? 'terminal' : 'chat',
        origin: 'home',
        // Only ownership knows whose workspace this is.
        homeChat: false,
        status,
        workspace: session.workspace,
        model: fact?.model ?? null,
        pendingQuestion: towerPendingQuestion(
          card,
          nativeQuestions.get(towerNativeQuestionKey(hostId, sessionKey))
        ),
        // Only a card carries a status clock; a bare tab's createdAt is not an update.
        updatedAt: card
          ? card.statusUpdatedAt || card.finishedAt || card.stateChangedAt || null
          : null,
        active: session.active
      },
      sessionKey,
      hostId,
      worktreeId: target.worktreeId,
      // The office folds antigravity into 'agy'; the rest of the app names it in full.
      agent: session.agent === 'agy' ? 'antigravity' : session.agent,
      task: card?.task?.trim() || null,
      endedTurn: towerSeenEndedTurn(card),
      finishedAt: card?.finishedAt ?? null,
      // A chat keeps its pane address without a card, so a worker can still name it as its parent.
      paneKey: card?.paneKey ?? (row.target.contentType === 'agent-session' ? sessionKey : null),
      entityId: row.tab.entityId,
      parentPaneKey: card?.parentPaneKey ?? null,
      dispatchId: fact?.dispatchId ?? null,
      dispatchStatus: fact?.dispatchStatus ?? null,
      hasCard: card !== undefined
    }
  })
  return sortTowerSessionRows(built)
}

export function sortTowerSessionRows(rows: TowerSessionRow[]): TowerSessionRow[] {
  return rows.sort(
    (a, b) =>
      rank(a.view.status) - rank(b.view.status) || (b.view.updatedAt ?? 0) - (a.view.updatedAt ?? 0)
  )
}

/** The sessions in a bot's home workspace on its host, most urgent first. */
export function botSessionRows(
  rows: readonly TowerSessionRow[],
  home: { hostId: string; worktreeId: string }
): TowerSessionRow[] {
  return sortTowerSessionRows(
    rows.filter((row) => row.hostId === home.hostId && row.worktreeId === home.worktreeId)
  )
}

/** The sessions a session member has bound, most urgent first. */
export function boundSessionRows(
  rows: readonly TowerSessionRow[],
  source: { hostId: string; sessionKeys: readonly string[] }
): TowerSessionRow[] {
  return sortTowerSessionRows(
    source.sessionKeys.flatMap((key) =>
      rows.filter((row) => row.sessionKey === key && row.hostId === source.hostId)
    )
  )
}
