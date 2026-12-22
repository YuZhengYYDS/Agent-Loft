import type { TowerBridge } from '../../../../../shared/tower/tower-bridge-types'

// One answer per api object: the web client's api hands out a new proxy for every read of a property.
const bridges = new WeakMap<object, TowerBridge | null>()

/**
 * The bridge is absent in the web client and in fixtures: callers treat null as "not supported".
 * Asked by `in`, since the web client's api answers a read of any missing property with a stand-in.
 */
export function getTowerBridge(): TowerBridge | null {
  const api: unknown = (window as { api?: unknown }).api
  if (typeof api !== 'object' || api === null) {
    return null
  }
  let bridge = bridges.get(api)
  if (bridge === undefined) {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the preload exposes api.tower with the TowerBridge shape or not at all.
    bridge = 'tower' in api && api.tower ? (api.tower as TowerBridge) : null
    bridges.set(api, bridge)
  }
  return bridge
}
