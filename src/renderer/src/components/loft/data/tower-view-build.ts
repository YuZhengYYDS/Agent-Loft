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
import { towerCandidates, type TowerCandidateInputs } from './tower-candidates'
import { buildTowerMemberViews, type TowerMemberInputs } from './tower-members'

export const NOT_READY_TOWER_VIEW: TowerView = {
  ready: false,
  floors: [],
  members: [],
  counts: { members: 0, working: 0, needsInput: 0, failed: 0 },
  candidates: []
}

export type TowerViewInputs = TowerMemberInputs &
  Pick<TowerCandidateInputs, 'bots'> & {
    ready: boolean
    board: TowerCommanderBoard | null
  }

const countOf = (members: readonly TowerMemberView[], statuses: readonly TowerStatus[]): number =>
  members.filter((member) => statuses.includes(member.status)).length

export function buildTowerView(inputs: TowerViewInputs): TowerView {
  if (!inputs.ready) {
    return NOT_READY_TOWER_VIEW
  }
  const { plan, deps } = inputs
  const members = buildTowerMemberViews(inputs)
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
  return {
    ready: true,
    floors,
    members,
    counts: {
      members: members.length,
      working: countOf(members, TOWER_WORKING_STATUSES),
      needsInput: countOf(members, ['needs-input']),
      failed: countOf(members, ['failed'])
    },
    candidates: towerCandidates({
      state: inputs.state,
      bots: inputs.bots,
      sessionRows: inputs.sessionRows,
      agentLabel: deps.agentLabel,
      formatEmployeeNo: deps.formatEmployeeNo
    })
  }
}
