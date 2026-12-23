import {
  TOWER_WORKING_STATUSES,
  type TowerStatus
} from '../../../../../shared/tower/tower-status-contract'
import type {
  TowerCommanderBoard,
  TowerFloorView,
  TowerMemberView,
  TowerView
} from '../tower-view-contract'
import {
  sessionCandidatePlaces,
  towerCandidates,
  type TowerCandidateInputs
} from './tower-candidates'
import { assignTowerSessions } from './tower-ownership'
import { buildTowerMemberViews, type TowerMemberInputs } from './tower-members'

export const NOT_READY_TOWER_VIEW: TowerView = {
  ready: false,
  error: null,
  botsEnabled: true,
  floors: [],
  members: [],
  counts: { members: 0, working: 0, needsInput: 0, failed: 0 },
  candidates: []
}

export type TowerViewInputs = Omit<TowerMemberInputs, 'ownedRows'> &
  Pick<TowerCandidateInputs, 'bots' | 'groups' | 'sessionRows'> & {
    ready: boolean
    /** The Bots feature; off shows bot members by their last known name and offers no bot. */
    botsEnabled: boolean
    board: TowerCommanderBoard | null
  }

/** The office before it can be drawn: loading while `error` is null, else why it cannot load. */
export function unreadyTowerView(error: TowerView['error'], botsEnabled: boolean): TowerView {
  return error || !botsEnabled
    ? { ...NOT_READY_TOWER_VIEW, error, botsEnabled }
    : NOT_READY_TOWER_VIEW
}

const countOf = (members: readonly TowerMemberView[], statuses: readonly TowerStatus[]): number =>
  members.filter((member) => statuses.includes(member.status)).length

export type TowerViewParts = {
  view: TowerView
  /** Where each candidate session is open, by host and key; what adding it resolves again at submit. */
  places: ReadonlyMap<string, string[]>
}

export const buildTowerView = (inputs: TowerViewInputs): TowerView =>
  buildTowerViewParts(inputs).view

export function buildTowerViewParts(inputs: TowerViewInputs): TowerViewParts {
  if (!inputs.ready) {
    return { view: unreadyTowerView(null, inputs.botsEnabled), places: new Map() }
  }
  const { plan, deps } = inputs
  const ownedRows = assignTowerSessions({
    members: inputs.state.members.filter((member) => member.presence === 'active'),
    botsByRef: inputs.botsByRef,
    groups: inputs.groups,
    rows: inputs.sessionRows
  })
  const members = buildTowerMemberViews({ ...inputs, ownedRows })
  const bySeat = new Map(members.map((member) => [`${member.floor}:${member.seat}`, member]))
  const commander = members.find((member) => member.isCommander) ?? null
  const floors: TowerFloorView[] = [
    {
      kind: 'commander',
      floor: plan.commanderFloor,
      commander,
      board: commander ? inputs.board : null
    },
    ...plan.floors.toReversed().map((floor): TowerFloorView => ({
      kind: 'regular',
      floor: floor.floor,
      seats: floor.seats.map((_, seat) => bySeat.get(`${floor.floor}:${seat}`) ?? null)
    }))
  ]
  const candidateInputs: TowerCandidateInputs = {
    state: inputs.state,
    bots: inputs.bots,
    sessionRows: inputs.sessionRows,
    groups: inputs.groups,
    ownedIds: new Set([...ownedRows.values()].flatMap((rows) => rows.map((row) => row.view.id))),
    agentLabel: deps.agentLabel,
    formatEmployeeNo: deps.formatEmployeeNo
  }
  const view: TowerView = {
    ready: true,
    error: null,
    botsEnabled: inputs.botsEnabled,
    floors,
    members,
    counts: {
      members: members.length,
      working: countOf(members, TOWER_WORKING_STATUSES),
      needsInput: countOf(members, ['needs-input']),
      failed: countOf(members, ['failed'])
    },
    candidates: towerCandidates(candidateInputs)
  }
  return { view, places: sessionCandidatePlaces(candidateInputs) }
}
