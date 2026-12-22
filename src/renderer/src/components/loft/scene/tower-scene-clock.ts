// Single shared low-fps clock (10 fps) across all visible animated tower floors.

type TickListener = (tick: number) => void

const TICK_INTERVAL_MS = 100
const listeners = new Set<TickListener>()
let timerId: ReturnType<typeof setInterval> | null = null
let tickCount = 0

function startClockIfNeeded(): void {
  if (timerId !== null || listeners.size === 0) {
    return
  }
  timerId = setInterval(() => {
    tickCount += 1
    for (const listener of listeners) {
      listener(tickCount)
    }
  }, TICK_INTERVAL_MS)
}

function stopClockIfIdle(): void {
  if (timerId !== null && listeners.size === 0) {
    clearInterval(timerId)
    timerId = null
  }
}

export function subscribeTowerClock(listener: TickListener): () => void {
  listeners.add(listener)
  startClockIfNeeded()
  return () => {
    listeners.delete(listener)
    stopClockIfIdle()
  }
}

export function currentTowerTick(): number {
  return tickCount
}
