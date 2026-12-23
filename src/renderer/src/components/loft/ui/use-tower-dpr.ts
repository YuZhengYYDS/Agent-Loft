// Single source of truth for window.devicePixelRatio across Living Pixel Tower UI and scene.
import { useSyncExternalStore } from 'react'
import { onBotDocumentVisibilityChange } from '@/components/bots/bot-visibility-listener'
import { watchDevicePixelRatio } from '@/lib/device-pixel-ratio-watch'

const windowRestoredListeners = new Set<() => void>()

function readWindowDevicePixelRatio(): number {
  if (typeof window === 'undefined') {
    return 1
  }
  const value = window.devicePixelRatio
  return Number.isFinite(value) && value > 0 ? value : 1
}

function readServerDevicePixelRatio(): number {
  return 1
}

function subscribeTowerDevicePixelRatio(onStoreChange: () => void): () => void {
  if (typeof window === 'undefined') {
    return () => {}
  }
  const unwatchDpr = watchDevicePixelRatio(onStoreChange)
  let wasDocumentHidden = typeof document !== 'undefined' && document.visibilityState === 'hidden'
  const onVisibilityChange = (): void => {
    const hidden = typeof document !== 'undefined' && document.visibilityState === 'hidden'
    if (wasDocumentHidden && !hidden) {
      onStoreChange()
    }
    wasDocumentHidden = hidden
  }

  const onWindowShownChanged = window.api?.ui?.onWindowShownChanged
  let wasNativeHidden = false
  const unsubNative =
    typeof onWindowShownChanged === 'function'
      ? onWindowShownChanged((shown) => {
          if (wasNativeHidden && shown) {
            onStoreChange()
          }
          wasNativeHidden = !shown
        })
      : null

  windowRestoredListeners.add(onStoreChange)
  window.addEventListener('resize', onStoreChange)
  const unsubVisibility = onBotDocumentVisibilityChange(onVisibilityChange)

  return () => {
    unwatchDpr()
    windowRestoredListeners.delete(onStoreChange)
    window.removeEventListener('resize', onStoreChange)
    unsubVisibility()
    unsubNative?.()
  }
}

/** Notifies active DPR hooks when native visibility recovers without an explicit onWindowShownChanged(true). */
export function notifyTowerWindowRestored(): void {
  for (const listener of Array.from(windowRestoredListeners)) {
    listener()
  }
}

export function useTowerDevicePixelRatio(): number {
  return useSyncExternalStore(
    subscribeTowerDevicePixelRatio,
    readWindowDevicePixelRatio,
    readServerDevicePixelRatio
  )
}
