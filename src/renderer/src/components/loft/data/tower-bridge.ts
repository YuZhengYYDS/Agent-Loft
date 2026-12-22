import type { TowerBridge } from '../../../../../shared/tower/tower-bridge-types'

// The bridge is absent in the web client and in fixtures: callers treat null as "not ready".
export function getTowerBridge(): TowerBridge | null {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the preload exposes api.tower with the TowerBridge shape or not at all.
  const bridge = (window as { api?: { tower?: TowerBridge } }).api?.tower
  return bridge ?? null
}
