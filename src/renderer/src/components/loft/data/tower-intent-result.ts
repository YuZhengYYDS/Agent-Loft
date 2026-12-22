import {
  TOWER_SCHEMA_VERSION,
  type TowerIntentError,
  type TowerIntentResult,
  type TowerState
} from '../../../../../shared/tower/tower-state-contract'
import type { TowerActionFailure, TowerActionResult } from '../tower-view-contract'

const FAILURE: Record<TowerIntentError, TowerActionFailure> = {
  'unknown-member': 'gone',
  'seat-taken': 'seat-taken',
  'no-such-seat': 'failed',
  invalid: 'failed'
}

/** The web client's fallback bridge answers every call with undefined: that is no state. */
export function isTowerState(value: unknown): value is TowerState {
  return (
    typeof value === 'object' &&
    value !== null &&
    'schemaVersion' in value &&
    value.schemaVersion === TOWER_SCHEMA_VERSION &&
    'members' in value &&
    Array.isArray(value.members) &&
    'revision' in value &&
    typeof value.revision === 'number'
  )
}

/** A reply that is not a TowerIntentResult (such as the web fallback's undefined) is unavailable. */
export function towerActionResult(result: TowerIntentResult | undefined): TowerActionResult {
  if (typeof result !== 'object' || result === null || !isTowerState(result.state)) {
    return TOWER_UNAVAILABLE
  }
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
