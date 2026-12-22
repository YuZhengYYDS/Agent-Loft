// DOM/rAF slot animation and relative scroll-compensation helpers for Living Pixel Tower.
import type { FloorSceneHandle } from '../scene/tower-scene-contract'
import {
  easeOutCubic,
  FLOOR_CONTRACTION_DURATION_MS,
  FLOOR_EXPANSION_DURATION_MS,
  type NewlySeatedMember,
  type TowerFloorDiff
} from './tower-floor-choreography'

export type FloorSlotAnimation = {
  kind: 'expand' | 'contract'
  floorNum: number
  fromHeight: number
  toHeight: number
  currentHeight: number
  startTime: number
  durationMs: number
  onExpandHeightSettled?: () => void
  cancelPendingArrival?: () => void
}

export function scheduleTrackedTimer<K>(
  registry: Map<K, number>,
  key: K,
  delayMs: number,
  onFire: () => void
): void {
  const existing = registry.get(key)
  if (existing !== undefined) {
    window.clearTimeout(existing)
  }
  const timer = window.setTimeout(() => {
    registry.delete(key)
    onFire()
  }, delayMs)
  registry.set(key, timer)
}

export function applyRelativeScrollDelta(
  scrollEl: HTMLDivElement,
  prevScrollHeight: number,
  beforeScrollTop: number,
  fallbackScrollTop: number
): { nextScrollHeight: number; nextScrollTop: number } {
  const nextScrollHeight = scrollEl.scrollHeight
  const delta = nextScrollHeight - prevScrollHeight
  if (delta !== 0) {
    let baseScrollTop = beforeScrollTop
    if (delta < 0) {
      const newMax = Math.max(0, nextScrollHeight - scrollEl.clientHeight)
      if (beforeScrollTop >= newMax - 1) {
        baseScrollTop = Math.max(beforeScrollTop, fallbackScrollTop)
      }
    }
    scrollEl.scrollTop = Math.max(0, baseScrollTop + delta)
  }
  return { nextScrollHeight, nextScrollTop: scrollEl.scrollTop }
}

export function stepFloorAnimations(
  active: Map<number, FloorSlotAnimation>,
  now: number,
  floorElements: Map<string, HTMLDivElement>,
  contractingElements: Map<number, HTMLDivElement>
): FloorSlotAnimation[] {
  const completed: FloorSlotAnimation[] = []
  for (const anim of active.values()) {
    const elapsed = Math.max(0, now - anim.startTime)
    const progress = Math.min(1, elapsed / anim.durationMs)
    const curve = anim.kind === 'expand' ? progress : easeOutCubic(progress)
    const nextHeight =
      progress >= 1
        ? anim.toHeight
        : Math.round(anim.fromHeight + (anim.toHeight - anim.fromHeight) * curve)
    const slotEl =
      anim.kind === 'expand'
        ? floorElements.get(`regular-${anim.floorNum}`)
        : contractingElements.get(anim.floorNum)
    if (slotEl) {
      slotEl.style.height = `${nextHeight}px`
    }
    anim.currentHeight = nextHeight
    if (progress >= 1) {
      completed.push(anim)
    }
  }
  return completed
}

function createExpandConstructionCoordinator(
  floorNum: number,
  fromHeight: number,
  arriving: readonly NewlySeatedMember[],
  floorHandles: Map<number, FloorSceneHandle>,
  isAnimateActive: () => boolean
): { onExpandHeightSettled: () => void; cancelPendingArrival: () => void } {
  let heightSettled = false
  let constructionSettled = false
  let cancelled = false

  const tryPlayArrival = (): void => {
    if (cancelled || !heightSettled || !constructionSettled || !isAnimateActive()) {
      return
    }
    const liveHandle = floorHandles.get(floorNum)
    if (!liveHandle) {
      return
    }
    for (const entry of arriving) {
      void liveHandle.playArrival(entry.seat)
    }
  }

  // Trigger playConstruction() at t=0 only for fresh expansions from 0px so it unfolds once inside the centered slot.
  const handle = fromHeight === 0 ? floorHandles.get(floorNum) : undefined
  if (handle) {
    void handle.playConstruction().then(() => {
      constructionSettled = true
      tryPlayArrival()
    })
  } else {
    constructionSettled = true
  }

  return {
    onExpandHeightSettled: () => {
      heightSettled = true
      tryPlayArrival()
    },
    cancelPendingArrival: () => {
      cancelled = true
    }
  }
}

export function applyAnimatedFloorDiff(
  diff: TowerFloorDiff,
  active: Map<number, FloorSlotAnimation>,
  floorCssHeight: number,
  now: number,
  floorElements: Map<string, HTMLDivElement>,
  contractingElements: Map<number, HTMLDivElement>,
  floorHandles: Map<number, FloorSceneHandle>,
  isAnimateActive: () => boolean
): Set<number> {
  const cancelEmptyContracts = new Set<number>()

  for (const floorNum of diff.removedRegularFloors) {
    const existing = active.get(floorNum)
    existing?.cancelPendingArrival?.()
    if (existing?.kind === 'expand' && existing.currentHeight <= 0) {
      active.delete(floorNum)
      const el = contractingElements.get(floorNum)
      if (el) {
        el.style.height = '0px'
      }
      cancelEmptyContracts.add(floorNum)
      continue
    }
    const fromHeight = existing ? existing.currentHeight : floorCssHeight
    const el = contractingElements.get(floorNum)
    if (el) {
      el.style.height = `${fromHeight}px`
    }
    active.set(floorNum, {
      kind: 'contract',
      floorNum,
      fromHeight,
      toHeight: 0,
      currentHeight: fromHeight,
      startTime: now,
      durationMs: FLOOR_CONTRACTION_DURATION_MS
    })
  }

  for (const floorNum of diff.addedRegularFloors) {
    const existing = active.get(floorNum)
    existing?.cancelPendingArrival?.()
    const fromHeight = existing?.kind === 'contract' ? existing.currentHeight : 0
    const slotEl = floorElements.get(`regular-${floorNum}`)
    if (slotEl) {
      slotEl.style.height = `${fromHeight}px`
    }
    const arriving = diff.newlySeated.filter((entry) => entry.floor === floorNum)
    const coordinator = createExpandConstructionCoordinator(
      floorNum,
      fromHeight,
      arriving,
      floorHandles,
      isAnimateActive
    )
    active.set(floorNum, {
      kind: 'expand',
      floorNum,
      fromHeight,
      toHeight: floorCssHeight,
      currentHeight: fromHeight,
      startTime: now,
      durationMs: FLOOR_EXPANSION_DURATION_MS,
      onExpandHeightSettled: coordinator.onExpandHeightSettled,
      cancelPendingArrival: coordinator.cancelPendingArrival
    })
  }

  for (const anim of active.values()) {
    if (anim.kind === 'expand') {
      anim.toHeight = floorCssHeight
    }
    anim.currentHeight = Math.min(anim.currentHeight, floorCssHeight)
    const slotEl =
      anim.kind === 'expand'
        ? floorElements.get(`regular-${anim.floorNum}`)
        : contractingElements.get(anim.floorNum)
    if (slotEl) {
      slotEl.style.height = `${anim.currentHeight}px`
    }
  }

  return cancelEmptyContracts
}

export function settlePausedExpandHeights(
  active: Map<number, FloorSlotAnimation>,
  floorElements: Map<string, HTMLDivElement>,
  floorCssHeight: number
): void {
  for (const anim of active.values()) {
    anim.cancelPendingArrival?.()
    if (anim.kind === 'expand') {
      const slotEl = floorElements.get(`regular-${anim.floorNum}`)
      if (slotEl) {
        slotEl.style.height = `${floorCssHeight}px`
      }
    }
  }
  active.clear()
}

export function pruneDepartedHighlightTimers(
  timers: Map<string, number>,
  presentIds: ReadonlySet<string>
): string[] {
  const departed: string[] = []
  for (const [id, timer] of timers) {
    if (!presentIds.has(id)) {
      window.clearTimeout(timer)
      timers.delete(id)
      departed.push(id)
    }
  }
  return departed
}
