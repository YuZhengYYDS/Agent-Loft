import { planTowerFloors } from './tower-floor-plan'
import { applyTowerIntent, emptyTowerState } from './tower-state-reducer'
import type { TowerIntent, TowerState } from './tower-state-contract'

let readClock = 0
export function nextReadAt(): number {
  readClock += 1
  return readClock
}

export function makeEnv() {
  let n = 0
  return { now: 1000, newId: () => `m${++n}` }
}

export function apply(state: TowerState, intent: TowerIntent, env = makeEnv()) {
  return applyTowerIntent(state, intent, env)
}

export function addBots(
  count: number,
  hostId = 'h1'
): { state: TowerState; env: ReturnType<typeof makeEnv> } {
  const env = makeEnv()
  let state = emptyTowerState()
  for (let i = 1; i <= count; i++) {
    state = apply(
      state,
      {
        type: 'add-bot',
        requestId: `add-${hostId}-${i}`,
        hostId,
        botId: `b${i}`,
        name: `Bot ${i}`
      },
      env
    ).state
  }
  return { state, env }
}

export function seatOf(state: TowerState, memberId: string) {
  return state.members.find((m) => m.memberId === memberId)?.seat
}

export function floors(state: TowerState): [number, number] {
  const plan = planTowerFloors(state)
  return [plan.regularFloors, plan.commanderFloor]
}
