import type {
  TowerIntentError,
  TowerIntentResult
} from '../../../../../shared/tower/tower-state-contract'
import type { TowerActionFailure, TowerActionResult } from '../tower-view-contract'

const FAILURE: Record<TowerIntentError, TowerActionFailure> = {
  'unknown-member': 'gone',
  'seat-taken': 'seat-taken',
  'no-such-seat': 'failed',
  invalid: 'failed'
}

export function towerActionResult(result: TowerIntentResult): TowerActionResult {
  return result.error
    ? { ok: false, reason: FAILURE[result.error], message: result.error }
    : { ok: true, memberId: result.memberId }
}

export const TOWER_UNAVAILABLE: TowerActionResult = {
  ok: false,
  reason: 'unavailable',
  message: null
}

export function towerActionFailure(error: unknown): TowerActionResult {
  return { ok: false, reason: 'failed', message: error instanceof Error ? error.message : null }
}
