// Living Pixel Tower: which windows asked for collaboration events. With none, the collaboration
// source reads nothing: an event is sent once to the windows listening then, and never kept.

/** The part of a window's WebContents this needs. */
export type TowerCollabListenerWindow = {
  id: number
  once(event: 'destroyed', listener: () => void): unknown
  on(event: 'did-navigate', listener: () => void): unknown
}

const listeners = new Map<number, number>()
const watched = new WeakSet<TowerCollabListenerWindow>()
let changed: ((listening: boolean) => void) | null = null

/** Told each time the first window starts listening or the last one stops. */
export function setTowerCollabListeningChanged(
  listener: ((listening: boolean) => void) | null
): void {
  changed = listener
}

function change(apply: () => void): void {
  const before = listeners.size > 0
  apply()
  if (listeners.size > 0 !== before) {
    changed?.(!before)
  }
}

export function towerCollabListening(): boolean {
  return listeners.size > 0
}

/** One subscription made or dropped in a window; a closed or reloaded window drops all of its own. */
export function noteTowerCollabListener(
  window: TowerCollabListenerWindow,
  listening: boolean
): void {
  const count = (listeners.get(window.id) ?? 0) + (listening ? 1 : -1)
  change(() => (count > 0 ? listeners.set(window.id, count) : listeners.delete(window.id)))
  if (listening && !watched.has(window)) {
    watched.add(window)
    const forget = (): void => change(() => listeners.delete(window.id))
    window.once('destroyed', forget)
    // A reload ends the page's subscriptions without telling.
    window.on('did-navigate', forget)
  }
}
