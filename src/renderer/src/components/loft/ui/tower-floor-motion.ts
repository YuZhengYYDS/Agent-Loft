// DOM/rAF slot animation, construction choreography, and relative scroll-compensation helpers.
import type { FloorSceneHandle } from '../scene/tower-scene-contract'
import {
  easeOutCubic,
  FLOOR_EXPANSION_DURATION_MS,
  type NewlySeatedMember,
  type TowerFloorDiff
} from './tower-floor-choreography'

export type ConstructionLifecycleCallbacks = {
  isAnimateActive: () => boolean
  onConstructionSettled: (floorNum: number, arriving: readonly NewlySeatedMember[]) => void
}

export type PendingConstructionEntry = {
  floorNum: number
  arriving: NewlySeatedMember[]
  cancel: () => void
}

export type FloorSlotAnimation = {
  kind: 'expand' | 'contract'
  floorNum: number
  fromHeight: number
  toHeight: number
  currentHeight: number
  startTime: number
  /** False while an expansion from 0px is still waiting for its FloorSceneHandle so playConstruction() runs before height > 0. */
  constructionStarted: boolean
  pendingArriving: readonly NewlySeatedMember[]
}

export function applyRelativeScrollDelta(
  scrollEl: HTMLElement,
  prevScrollHeight: number,
  beforeScrollTop: number,
  fallbackScrollTop: number,
  measuredHeight?: number,
  forceWrite = false
): { nextScrollHeight: number; nextScrollTop: number } {
  const nextMeasuredHeight = measuredHeight ?? scrollEl.scrollHeight
  const delta = nextMeasuredHeight - prevScrollHeight
  if (delta !== 0 || forceWrite) {
    let baseScrollTop = beforeScrollTop
    if (delta < 0) {
      const newMax = Math.max(0, scrollEl.scrollHeight - scrollEl.clientHeight)
      if (beforeScrollTop >= newMax - 1) {
        baseScrollTop = Math.max(beforeScrollTop, fallbackScrollTop)
      }
    }
    const targetTop = Math.max(0, baseScrollTop + delta)
    if (delta !== 0 || scrollEl.scrollTop !== targetTop) {
      scrollEl.scrollTop = targetTop
    }
  }
  return { nextScrollHeight: nextMeasuredHeight, nextScrollTop: scrollEl.scrollTop }
}

export function startFloorConstruction(
  floorNum: number,
  arriving: readonly NewlySeatedMember[],
  floorHandles: Map<number, FloorSceneHandle>,
  pendingConstructions: Map<number, PendingConstructionEntry>,
  callbacks: ConstructionLifecycleCallbacks
): boolean {
  const handle = floorHandles.get(floorNum)
  if (!handle) {
    return false
  }
  pendingConstructions.get(floorNum)?.cancel()
  let cancelled = false
  const entry: PendingConstructionEntry = {
    floorNum,
    arriving: [...arriving],
    cancel: () => {
      cancelled = true
      if (pendingConstructions.get(floorNum) === entry) {
        pendingConstructions.delete(floorNum)
      }
    }
  }
  pendingConstructions.set(floorNum, entry)
  void handle.playConstruction().then(() => {
    if (pendingConstructions.get(floorNum) === entry) {
      pendingConstructions.delete(floorNum)
    }
    if (cancelled) {
      return
    }
    if (callbacks.isAnimateActive()) {
      const liveHandle = floorHandles.get(floorNum)
      if (liveHandle) {
        for (const seatEntry of entry.arriving) {
          void liveHandle.playArrival(seatEntry.seat)
        }
      }
    }
    callbacks.onConstructionSettled(floorNum, entry.arriving)
  })
  return true
}

export function stepFloorAnimations(
  active: Map<number, FloorSlotAnimation>,
  now: number,
  floorElements: Map<string, HTMLDivElement>,
  contractingElements: Map<number, HTMLDivElement>,
  floorHandles: Map<number, FloorSceneHandle>,
  pendingConstructions: Map<number, PendingConstructionEntry>,
  callbacks: ConstructionLifecycleCallbacks
): FloorSlotAnimation[] {
  const completed: FloorSlotAnimation[] = []
  for (const anim of active.values()) {
    const slotEl =
      anim.kind === 'expand'
        ? floorElements.get(`regular-${anim.floorNum}`)
        : contractingElements.get(anim.floorNum)

    // Never reveal height > 0 before playConstruction() has painted the empty room shell.
    if (anim.kind === 'expand' && !anim.constructionStarted) {
      if (!slotEl || slotEl.querySelector('canvas') === null) {
        // Off-screen unmounted floor: do not stall rAF or leave plates hidden.
        anim.constructionStarted = true
        callbacks.onConstructionSettled(anim.floorNum, anim.pendingArriving)
      } else {
        const started = startFloorConstruction(
          anim.floorNum,
          anim.pendingArriving,
          floorHandles,
          pendingConstructions,
          callbacks
        )
        if (!started) {
          slotEl.style.height = '0px'
          continue
        }
        anim.constructionStarted = true
        anim.startTime = now
      }
    }

    const elapsed = Math.max(0, now - anim.startTime)
    const progress = Math.min(1, elapsed / FLOOR_EXPANSION_DURATION_MS)
    const nextHeight =
      progress >= 1
        ? anim.toHeight
        : Math.round(anim.fromHeight + (anim.toHeight - anim.fromHeight) * easeOutCubic(progress))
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

export function applyAnimatedFloorDiff(
  diff: TowerFloorDiff,
  active: Map<number, FloorSlotAnimation>,
  floorCssHeight: number,
  now: number,
  floorElements: Map<string, HTMLDivElement>,
  contractingElements: Map<number, HTMLDivElement>,
  floorHandles: Map<number, FloorSceneHandle>,
  pendingConstructions: Map<number, PendingConstructionEntry>,
  callbacks: ConstructionLifecycleCallbacks
): Set<number> {
  const cancelEmptyContracts = new Set<number>()

  for (const floorNum of diff.removedRegularFloors) {
    pendingConstructions.get(floorNum)?.cancel()
    const existing = active.get(floorNum)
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
      constructionStarted: true,
      pendingArriving: []
    })
  }

  for (const floorNum of diff.addedRegularFloors) {
    const existing = active.get(floorNum)
    const fromHeight = existing?.kind === 'contract' ? existing.currentHeight : 0
    const slotEl = floorElements.get(`regular-${floorNum}`)
    if (slotEl) {
      slotEl.style.height = `${fromHeight}px`
    }
    const arriving = diff.newlySeated.filter((entry) => entry.floor === floorNum)
    const hasCanvas = slotEl?.querySelector('canvas') !== null && slotEl !== undefined
    let constructionStarted = true
    if (fromHeight === 0) {
      if (hasCanvas) {
        constructionStarted = startFloorConstruction(
          floorNum,
          arriving,
          floorHandles,
          pendingConstructions,
          callbacks
        )
      } else {
        callbacks.onConstructionSettled(floorNum, [])
      }
    }
    active.set(floorNum, {
      kind: 'expand',
      floorNum,
      fromHeight,
      toHeight: floorCssHeight,
      currentHeight: fromHeight,
      startTime: now,
      constructionStarted,
      pendingArriving: arriving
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
  pendingConstructions: Map<number, PendingConstructionEntry>,
  floorElements: Map<string, HTMLDivElement>,
  floorCssHeight: number
): void {
  for (const entry of pendingConstructions.values()) {
    entry.cancel()
  }
  for (const anim of active.values()) {
    if (anim.kind === 'expand') {
      const slotEl = floorElements.get(`regular-${anim.floorNum}`)
      if (slotEl) {
        slotEl.style.height = `${floorCssHeight}px`
      }
    }
  }
  active.clear()
}

export function routeNewlySeatedMembers(
  diff: TowerFloorDiff,
  animate: boolean,
  active: Map<number, FloorSlotAnimation>,
  pendingConstructions: Map<number, PendingConstructionEntry>,
  floorHandles: Map<number, FloorSceneHandle>
): NewlySeatedMember[] {
  const addedSet = new Set(diff.addedRegularFloors)
  const immediate: NewlySeatedMember[] = []
  for (const entry of diff.newlySeated) {
    const awaitingConstruction =
      pendingConstructions.has(entry.floor) ||
      active.get(entry.floor)?.constructionStarted === false
    if (animate && awaitingConstruction) {
      const pending = pendingConstructions.get(entry.floor)
      if (pending && !addedSet.has(entry.floor)) {
        pending.arriving.push(entry)
      }
      continue
    }
    immediate.push(entry)
    if (animate) {
      void floorHandles.get(entry.floor)?.playArrival(entry.seat)
    }
  }
  return immediate
}
