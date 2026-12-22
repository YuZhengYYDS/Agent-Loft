// Single source of truth for window.devicePixelRatio across Living Pixel Tower UI and scene.
import { useEffect, useRef, useState } from 'react'
import { onBotDocumentVisibilityChange } from '@/components/bots/bot-visibility-listener'

const windowRestoredListeners = new Set<() => void>()

function readWindowDevicePixelRatio(): number {
  if (typeof window === 'undefined') {
    return 1
  }
  const value = window.devicePixelRatio
  return Number.isFinite(value) && value > 0 ? value : 1
}

function observeDevicePixelBox(target: Element, onChange: () => void): () => void {
  const observer = new ResizeObserver(onChange)
  try {
    observer.observe(target, { box: 'device-pixel-content-box' })
  } catch {
    observer.disconnect()
    return () => {}
  }
  return () => observer.disconnect()
}

/** Notifies active DPR hooks when native visibility recovers without an explicit onWindowShownChanged(true). */
export function notifyTowerWindowRestored(): void {
  for (const listener of Array.from(windowRestoredListeners)) {
    listener()
  }
}

export function useTowerDevicePixelRatio(
  observeTargetRef?: React.RefObject<Element | null>
): number {
  const [dpr, setDpr] = useState(readWindowDevicePixelRatio)
  const syncRef = useRef<(() => void) | null>(null)

  // Primary trigger: device-pixel-content-box ResizeObserver fires when DPR changes even if CSS size is unchanged.
  useEffect(() => {
    if (typeof window === 'undefined' || typeof ResizeObserver === 'undefined') {
      return
    }
    const target = observeTargetRef?.current ?? document.documentElement
    if (!target) {
      return
    }
    return observeDevicePixelBox(target, () => setDpr(readWindowDevicePixelRatio()))
  }, [observeTargetRef])

  useEffect(() => {
    if (typeof window === 'undefined') {
      return
    }
    const sync = (): void => setDpr(readWindowDevicePixelRatio())
    syncRef.current = sync
    let wasDocumentHidden = typeof document !== 'undefined' && document.visibilityState === 'hidden'
    const onVisibilityChange = (): void => {
      const hidden = typeof document !== 'undefined' && document.visibilityState === 'hidden'
      if (wasDocumentHidden && !hidden) {
        sync()
      }
      wasDocumentHidden = hidden
    }

    const onWindowShownChanged = window.api?.ui?.onWindowShownChanged
    let wasNativeHidden = false
    const unsubNative =
      typeof onWindowShownChanged === 'function'
        ? onWindowShownChanged((shown) => {
            if (wasNativeHidden && shown) {
              sync()
            }
            wasNativeHidden = !shown
          })
        : null

    windowRestoredListeners.add(sync)
    window.addEventListener('resize', sync)
    const unsubVisibility = onBotDocumentVisibilityChange(onVisibilityChange)
    return () => {
      syncRef.current = null
      windowRestoredListeners.delete(sync)
      window.removeEventListener('resize', sync)
      unsubVisibility()
      unsubNative?.()
    }
  }, [])

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return
    }
    const media = window.matchMedia(`(resolution: ${dpr}dppx)`)
    const onDprChange = (): void => setDpr(readWindowDevicePixelRatio())
    media.addEventListener('change', onDprChange)
    return () => media.removeEventListener('change', onDprChange)
  }, [dpr])

  // Render fallback: reconcile DPR if it changed silently before this render without firing an event.
  useEffect(() => {
    syncRef.current?.()
  })

  return dpr
}
