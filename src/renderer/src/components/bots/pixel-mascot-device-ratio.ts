// One display-scale watcher shared by every pixel avatar tile: it starts with the first tile and stops after the last.
import { useSyncExternalStore } from 'react'
import { watchDevicePixelRatio } from '@/lib/device-pixel-ratio-watch'
import { onBotDocumentVisibilityChange } from './bot-visibility-listener'

const tiles = new Set<() => void>()
let stopWatching: (() => void) | null = null
let notifiedRatio = 1

export function readDeviceRatio(): number {
  return typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1
}

// Why: resize and visibility fire at a steady scale too; only an actual change walks the tiles.
function recheck(): void {
  const ratio = readDeviceRatio()
  if (ratio === notifiedRatio) {
    return
  }
  notifiedRatio = ratio
  for (const tile of Array.from(tiles)) {
    tile()
  }
}

function startWatching(): () => void {
  notifiedRatio = readDeviceRatio()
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
