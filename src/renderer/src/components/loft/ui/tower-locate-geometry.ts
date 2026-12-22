// Pure vertical and horizontal viewport-alignment geometry for floor and seat-plate locate jumps.
import type { TowerFloorView } from '../tower-view-contract'
import { floorStableKey } from './tower-floor-choreography'

export const TOWER_PREMOUNT_BUFFER_PX = 420
const FALLBACK_NEIGHBOR_RADIUS = 2

type LocateScrollPlan = {
  targetScrollTop: number
  floorTop: number
  floorBottom: number
  clientHeight: number
  scrollRect: DOMRect
  directScroll: boolean
}

export function computeLocateScrollPlan(
  scrollEl: HTMLElement | null,
  targetEl: HTMLElement,
  plateEl?: HTMLElement | null
): LocateScrollPlan | null {
  if (!scrollEl) {
    return null
  }
  const scrollRect = scrollEl.getBoundingClientRect()
  const floorRect = targetEl.getBoundingClientRect()
  const clientHeight = scrollEl.clientHeight || scrollRect.height
  if (clientHeight <= 0 || floorRect.height <= 0) {
    return null
  }
  const currentTop = scrollEl.scrollTop
  const floorTop = floorRect.top - scrollRect.top + currentTop
  const floorBottom = floorTop + floorRect.height
  const spansViewport = floorTop < currentTop && floorBottom > currentTop + clientHeight
  const floorTarget = spansViewport
    ? currentTop
    : floorTop < currentTop
      ? floorTop
      : floorBottom > currentTop + clientHeight
        ? floorBottom - clientHeight
        : currentTop
  const maxScroll = Math.max(0, scrollEl.scrollHeight - clientHeight)
  let targetScrollTop = Math.max(0, Math.min(maxScroll, floorTarget))
  let directScroll = false
  const plateRect = plateEl?.getBoundingClientRect()
  if (plateRect && plateRect.height > 0) {
    const plateTop = plateRect.top - scrollRect.top + currentTop
    const plateBottom = plateTop + plateRect.height
    const clippedBottom = plateBottom > targetScrollTop + clientHeight
    const clippedTop =
      plateTop < (clippedBottom ? Math.ceil(plateBottom - clientHeight) : targetScrollTop)
    if (clippedBottom) {
      targetScrollTop = Math.ceil(plateBottom - clientHeight)
    }
    if (clippedTop) {
      targetScrollTop = Math.floor(plateTop)
    }
    targetScrollTop = Math.max(0, Math.min(maxScroll, targetScrollTop))
    directScroll = clippedBottom || clippedTop || floorRect.height > clientHeight
  }
  return { targetScrollTop, floorTop, floorBottom, clientHeight, scrollRect, directScroll }
}

export function collectTargetViewportFloorKeys(
  floors: readonly TowerFloorView[],
  targetKey: string,
  floorElements: ReadonlyMap<string, HTMLDivElement>,
  scrollEl: HTMLElement | null,
  plan: LocateScrollPlan | null
): string[] {
  const targetIdx = floors.findIndex((floor) => floorStableKey(floor) === targetKey)
  if (targetIdx === -1) {
    return [targetKey]
  }
  if (scrollEl && plan) {
    const windowTop = Math.min(plan.floorTop, plan.targetScrollTop) - TOWER_PREMOUNT_BUFFER_PX
    const windowBottom =
      Math.max(plan.floorBottom, plan.targetScrollTop + plan.clientHeight) +
      TOWER_PREMOUNT_BUFFER_PX
    const keys: string[] = []
    for (const floor of floors) {
      const key = floorStableKey(floor)
      const el = floorElements.get(key)
      if (!el) {
        continue
      }
      const rect = el.getBoundingClientRect()
      const top = rect.top - plan.scrollRect.top + scrollEl.scrollTop
      if (top + rect.height >= windowTop && top <= windowBottom) {
        keys.push(key)
      }
    }
    if (keys.length > 0) {
      return keys
    }
  }
  const start = Math.max(0, targetIdx - FALLBACK_NEIGHBOR_RADIUS)
  const end = Math.min(floors.length - 1, targetIdx + FALLBACK_NEIGHBOR_RADIUS)
  return floors.slice(start, end + 1).map(floorStableKey)
}

function computeHorizontalScrollLeft(
  stageEl: HTMLElement | null,
  plateEl?: HTMLElement | null
): { targetLeft: number; hasOverflow: boolean } {
  if (!stageEl || !plateEl || stageEl.scrollWidth <= stageEl.clientWidth) {
    return { targetLeft: 0, hasOverflow: false }
  }
  const stageRect = stageEl.getBoundingClientRect()
  const plateRect = plateEl.getBoundingClientRect()
  const clientWidth = stageEl.clientWidth || stageRect.width
  if (clientWidth <= 0 || plateRect.width <= 0) {
    return { targetLeft: stageEl.scrollLeft, hasOverflow: true }
  }
  const currentLeft = stageEl.scrollLeft
  const plateLeft = plateRect.left - stageRect.left + currentLeft
  const plateRight = plateLeft + plateRect.width
  let targetLeft = currentLeft
  if (plateRight > targetLeft + clientWidth) {
    targetLeft = Math.ceil(plateRight - clientWidth)
  }
  if (plateLeft < targetLeft) {
    targetLeft = Math.floor(plateLeft)
  }
  const maxLeft = Math.max(0, stageEl.scrollWidth - clientWidth)
  return { targetLeft: Math.max(0, Math.min(maxLeft, targetLeft)), hasOverflow: true }
}

export function applyLocateScroll(
  scrollEl: HTMLElement | null,
  stageEl: HTMLElement | null,
  element: HTMLElement,
  plan: LocateScrollPlan | null,
  behavior: ScrollBehavior,
  plateEl?: HTMLElement | null
): number {
  const horiz = computeHorizontalScrollLeft(stageEl, plateEl)
  const useDirectVertical = Boolean(scrollEl && plan && (plan.directScroll || horiz.hasOverflow))
  let nextTop = scrollEl?.scrollTop ?? 0
  if (useDirectVertical && scrollEl && plan) {
    const sameAxisEl = stageEl === scrollEl && horiz.hasOverflow
    if (behavior === 'smooth' && typeof scrollEl.scrollTo === 'function') {
      scrollEl.scrollTo(
        sameAxisEl
          ? { top: plan.targetScrollTop, left: horiz.targetLeft, behavior: 'smooth' }
          : { top: plan.targetScrollTop, behavior: 'smooth' }
      )
    } else {
      scrollEl.scrollTop = plan.targetScrollTop
      if (sameAxisEl) {
        scrollEl.scrollLeft = horiz.targetLeft
      }
    }
    nextTop = plan.targetScrollTop
  } else {
    element.scrollIntoView({ block: 'nearest', behavior })
    nextTop = scrollEl?.scrollTop ?? 0
  }
  if (horiz.hasOverflow && stageEl && (stageEl !== scrollEl || !useDirectVertical)) {
    if (stageEl.scrollLeft !== horiz.targetLeft) {
      if (behavior === 'smooth' && typeof stageEl.scrollTo === 'function') {
        stageEl.scrollTo({ left: horiz.targetLeft, behavior: 'smooth' })
      } else {
        stageEl.scrollLeft = horiz.targetLeft
      }
    }
  }
  return nextTop
}
