import type { TowerBridge } from '../../../../../shared/tower/tower-bridge-types'

// The bridge is absent in the web client and in fixtures: callers treat null as "not ready".
export function getTowerBridge(): TowerBridge | null {
  const bridge = (window as { api?: { tower?: TowerBridge } }).api?.tower
  return bridge ?? null
}
