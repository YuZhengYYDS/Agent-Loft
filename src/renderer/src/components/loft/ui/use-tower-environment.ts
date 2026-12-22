import { useEffect, useRef, useState } from 'react'
import { onBotDocumentVisibilityChange } from '@/components/bots/bot-visibility-listener'
import { prefersReducedMotion, readDocumentTheme } from './tower-presentation'
import { notifyTowerWindowRestored } from './use-tower-dpr'

const NATIVE_VISIBILITY_RECHECK_DELAYS_MS = [500, 1000, 2000] as const

function isDocumentVisible(): boolean {
  return typeof document === 'undefined' ? true : document.visibilityState !== 'hidden'
}

/**
 * Watches for window restore after native `onWindowShownChanged(false)` — fast restores (~350ms)
 * can omit `onWindowShownChanged(true)`, so we re-query `isWindowShown()` on DOM wake signals and
 * on a backing-off timer until the window is shown again or the watcher is torn down.
 */
function watchNativeWindowRecovery(
  isWindowShown: () => Promise<boolean>,
  getGeneration: () => number,
  onRecovered: () => void
): () => void {
  let active = true
  let inFlight = false
  let pendingRecheck = false
  let delayIndex = 0
  let timerId: number | null = null

  const clearTimer = (): void => {
    if (timerId !== null) {
      window.clearTimeout(timerId)
      timerId = null
    }
  }

  const scheduleNextRecheck = (): void => {
    clearTimer()
    if (!active) {
      return
    }
    const delay =
      NATIVE_VISIBILITY_RECHECK_DELAYS_MS[
        Math.min(delayIndex, NATIVE_VISIBILITY_RECHECK_DELAYS_MS.length - 1)
      ]
    delayIndex += 1
    timerId = window.setTimeout(() => {
      timerId = null
      recheck()
    }, delay)
  }

  const recheck = (): void => {
    if (!active) {
      return
    }
    if (inFlight) {
      pendingRecheck = true
      return
    }
    inFlight = true
    pendingRecheck = false
    const callGeneration = getGeneration()
    let probe: Promise<boolean>
    try {
      probe = Promise.resolve(isWindowShown())
    } catch {
      inFlight = false
      scheduleNextRecheck()
      return
    }
    void probe
      .then((shown) => {
        inFlight = false
        if (!active) {
          return
        }
        if (getGeneration() !== callGeneration) {
          scheduleNextRecheck()
          return
        }
        if (shown) {
          onRecovered()
          return
        }
        if (pendingRecheck) {
          pendingRecheck = false
          recheck()
          return
        }
        scheduleNextRecheck()
      })
      .catch(() => {
        inFlight = false
        if (active) {
          scheduleNextRecheck()
        }
      })
  }

  const onRecoverySignal = (): void => {
    delayIndex = 0
    recheck()
  }

  const unsubVisibility = onBotDocumentVisibilityChange(onRecoverySignal)
  window.addEventListener('focus', onRecoverySignal)
  window.addEventListener('pointerdown', onRecoverySignal, { capture: true, passive: true })
  window.addEventListener('keydown', onRecoverySignal, { capture: true, passive: true })
  scheduleNextRecheck()

  return () => {
    active = false
    clearTimer()
    unsubVisibility()
    window.removeEventListener('focus', onRecoverySignal)
    window.removeEventListener('pointerdown', onRecoverySignal, { capture: true })
    window.removeEventListener('keydown', onRecoverySignal, { capture: true })
  }
}

export function useTowerEnvironment(): {
  theme: 'light' | 'dark'
  reducedMotion: boolean
  windowVisible: boolean
} {
  const [theme, setTheme] = useState<'light' | 'dark'>(readDocumentTheme)
  const [reducedMotion, setReducedMotion] = useState(prefersReducedMotion)
  const [documentVisible, setDocumentVisible] = useState(isDocumentVisible)
  // Start visible on mount: background-launched windows report isWindowShown() === false.
  const [nativeWindowHidden, setNativeWindowHidden] = useState(false)
  const nativeGenerationRef = useRef(0)

  useEffect(() => {
    if (typeof document === 'undefined') {
      return
    }
    const sync = (): void => setTheme(readDocumentTheme())
    sync()
    const observer = new MutationObserver(sync)
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return
    }
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onChange = (): void => setReducedMotion(media.matches)
    onChange()
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [])

  useEffect(() => {
    if (typeof document === 'undefined') {
      return
    }
    const sync = (): void => setDocumentVisible(isDocumentVisible())
    sync()
    return onBotDocumentVisibilityChange(sync)
  }, [])

  useEffect(() => {
    const onWindowShownChanged =
      typeof window !== 'undefined' ? window.api?.ui?.onWindowShownChanged : undefined
    if (typeof onWindowShownChanged !== 'function') {
      return
    }
    return onWindowShownChanged((shown) => {
      nativeGenerationRef.current += 1
      setNativeWindowHidden(!shown)
    })
  }, [])

  useEffect(() => {
    if (!nativeWindowHidden || typeof window === 'undefined') {
      return
    }
    const isWindowShown = window.api?.ui?.isWindowShown
    if (typeof isWindowShown !== 'function') {
      return
    }
    return watchNativeWindowRecovery(
      isWindowShown,
      () => nativeGenerationRef.current,
      () => {
        setNativeWindowHidden(false)
        notifyTowerWindowRestored()
      }
    )
  }, [nativeWindowHidden])

  return { theme, reducedMotion, windowVisible: documentVisible && !nativeWindowHidden }
}
