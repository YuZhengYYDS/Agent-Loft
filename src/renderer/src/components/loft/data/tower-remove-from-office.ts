import type { TowerBridge } from '../../../../../shared/tower/tower-bridge-types'
import type { TowerActionResult } from '../tower-view-contract'
import { TOWER_UNAVAILABLE, towerActionFailure, towerActionResult } from './tower-intent-result'

/** Only takes the member out of the office: no bot, workspace, session or process is touched. */
export async function removeFromOffice(
  bridge: TowerBridge | null,
  memberId: string,
  requestId: string
): Promise<TowerActionResult> {
  if (!bridge) {
    return TOWER_UNAVAILABLE
  }
  try {
    return towerActionResult(await bridge.apply({ type: 'remove', requestId, memberId }))
  } catch (error) {
    return towerActionFailure(error)
  }
}
