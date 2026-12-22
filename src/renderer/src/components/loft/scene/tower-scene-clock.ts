// Single shared low-fps clock (10 fps) across all visible animated tower floors.
// Pauses its interval while document.visibilityState === 'hidden' and resumes on visibilitychange.
// Safe when document is undefined; a never-shown Electron window with visibilityState === 'visible' keeps ticking.

type TickListener = (tick: number) => void

const TICK_INTERVAL_MS = 100
const listeners = new Set<TickListener>()
let timerId: ReturnType<typeof setInterval> | null = null
let visibilityAttached = false
let tickCount = 0

function isDocumentHidden(): boolean {
  return typeof document !== 'undefined' && document.visibilityState === 'hidden'
}

function clearClockTimer(): void {
  if (timerId !== null) {
    clearInterval(timerId)
    timerId = null
  }
}

function startClockIfNeeded(): void {
  if (timerId !== null || listeners.size === 0 || isDocumentHidden()) {
    return
  }
  timerId = setInterval(() => {
    tickCount += 1
    for (const listener of listeners) {
      listener(tickCount)
    }
  }, TICK_INTERVAL_MS)
}

function handleVisibilityChange(): void {
  if (isDocumentHidden()) {
    clearClockTimer()
  } else {
    startClockIfNeeded()
  }
}

function attachVisibilityIfNeeded(): void {
  if (visibilityAttached || typeof document === 'undefined' || listeners.size === 0) {
    return
  }
  document.addEventListener('visibilitychange', handleVisibilityChange)
  visibilityAttached = true
}

function detachVisibilityIfIdle(): void {
  if (!visibilityAttached || listeners.size > 0 || typeof document === 'undefined') {
    return
  }
  document.removeEventListener('visibilitychange', handleVisibilityChange)
  visibilityAttached = false
}

export function subscribeTowerClock(listener: TickListener): () => void {
  listeners.add(listener)
  attachVisibilityIfNeeded()
  startClockIfNeeded()
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) {
      clearClockTimer()
      detachVisibilityIfIdle()
    }
  }
}

export function currentTowerTick(): number {
  return tickCount
}
