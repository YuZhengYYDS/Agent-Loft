// One display-scale watcher shared by every pixel avatar tile: it starts with the first tile and stops after the last.
import { useSyncExternalStore } from 'react'
import { watchDevicePixelRatio } from '@/lib/device-pixel-ratio-watch'
import { onBotDocumentVisibilityChange } from './bot-visibility-listener'

const tiles = new Set<() => void>()
let stopWatching: (() => void) | null = null

export function readDeviceRatio(): number {
  return typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1
}

// Why: a tile may hold a ratio it read while rendering; each one re-renders only if its own value differs.
function recheck(): void {
  for (const tile of Array.from(tiles)) {
    tile()
  }
}

function startWatching(): () => void {
  const unwatchRatio = watchDevicePixelRatio(recheck)
  const unwatchVisibility = onBotDocumentVisibilityChange(recheck)
  const onWindowShownChanged = window.api?.ui?.onWindowShownChanged
  const unwatchShown =
    typeof onWindowShownChanged === 'function' ? onWindowShownChanged(recheck) : null
  window.addEventListener('resize', recheck)
  return () => {
    unwatchRatio()
    unwatchVisibility()
    unwatchShown?.()
    window.removeEventListener('resize', recheck)
  }
}

function subscribe(onChange: () => void): () => void {
  if (typeof window === 'undefined') {
    return () => {}
  }
  tiles.add(onChange)
  stopWatching ??= startWatching()
  return () => {
    tiles.delete(onChange)
    if (tiles.size === 0) {
      stopWatching?.()
      stopWatching = null
    }
  }
}

/** The live device pixel ratio; also re-read on each render, since some scale changes notify nothing. */
export function usePixelMascotDeviceRatio(): number {
  return useSyncExternalStore(subscribe, readDeviceRatio, readDeviceRatio)
}
