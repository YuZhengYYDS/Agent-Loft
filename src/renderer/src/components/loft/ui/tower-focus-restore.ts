// Reliable focus capture and post-close restoration across Radix modal exit animations and floor contractions.
import type { TowerFloorView, TowerMemberView } from '../tower-view-contract'

export type TowerFocusAnchor = {
  element: HTMLElement | null
  seatKey: string | null
  floor: number | null
  /** Stable attribute selector used when the opener button unmounts & remounts (e.g. search trigger). */
  selector?: string | null
}

export function resolveDefaultSeatKey(
  floors: readonly TowerFloorView[],
  selectedMember: TowerMemberView | null
): string | null {
  if (selectedMember) {
    return selectedMember.isCommander || selectedMember.seat === null
      ? 'commander'
      : `${selectedMember.floor}-${selectedMember.seat}`
  }
  const commanderFloor = floors.find((floor) => floor.kind === 'commander')
  if (commanderFloor) {
    return 'commander'
  }
  const topRegular = floors.find((floor) => floor.kind === 'regular')
  return topRegular ? `${topRegular.floor}-0` : null
}

const POST_CLOSE_GUARD_MS = 260

function isFocusable(element: HTMLElement | null): element is HTMLElement {
  return (
    element !== null &&
    element.isConnected &&
    !element.hasAttribute('disabled') &&
    element.getAttribute('aria-hidden') !== 'true'
  )
}

export function captureTowerFocusAnchor(active: Element | null): TowerFocusAnchor {
  const element = active instanceof HTMLElement ? active : null
  const seatEl = element?.closest<HTMLElement>('[data-tower-seat]') ?? null
  const seatKey = seatEl?.getAttribute('data-tower-seat') ?? null
  const floorAttr = seatEl
    ?.closest<HTMLElement>('[data-tower-floor]')
    ?.getAttribute('data-tower-floor')
  const floor = floorAttr !== null && floorAttr !== undefined ? Number(floorAttr) : null
  const selector = element?.closest('[data-tower-search-trigger]')
    ? '[data-tower-search-trigger]'
    : null
  return {
    element,
    seatKey,
    floor: floor !== null && Number.isFinite(floor) ? floor : null,
    selector
  }
}

export function resolveTowerFocusElement(
  anchor: TowerFocusAnchor | null,
  officeRoot: HTMLElement | null
): HTMLElement | null {
  if (!officeRoot || !officeRoot.isConnected) {
    return isFocusable(anchor?.element ?? null) ? anchor!.element : null
  }
  if (anchor?.seatKey) {
    const exact = officeRoot.querySelector<HTMLElement>(`[data-tower-seat="${anchor.seatKey}"]`)
    if (isFocusable(exact)) {
      return exact
    }
    if (anchor.floor !== null) {
      const sameFloorSeat = officeRoot.querySelector<HTMLElement>(
        `[data-tower-floor="${anchor.floor}"] [data-tower-seat]`
      )
      if (isFocusable(sameFloorSeat)) {
        return sameFloorSeat
      }
    }
  } else {
    if (anchor?.element && officeRoot.contains(anchor.element) && isFocusable(anchor.element)) {
      return anchor.element
    }
    if (anchor?.selector) {
      const bySelector = officeRoot.querySelector<HTMLElement>(anchor.selector)
      if (isFocusable(bySelector)) {
        return bySelector
      }
    }
  }

  const commanderSeat = officeRoot.querySelector<HTMLElement>('[data-tower-seat="commander"]')
  if (isFocusable(commanderSeat)) {
    return commanderSeat
  }
  const firstSeat = officeRoot.querySelector<HTMLElement>('[data-tower-seat]')
  if (isFocusable(firstSeat)) {
    return firstSeat
  }
  return officeRoot
}

export type TowerFocusRestoreHandle = {
  cancel: () => void
}

/**
 * Restores focus immediately, on the next animation frame, and again after Radix's ~200ms
 * close animation completes if focus dropped onto document.body or outside the office dialog.
 */
export function scheduleTowerFocusRestore(options: {
  anchor: TowerFocusAnchor | null
  getOfficeRoot: () => HTMLElement | null
  focusSeat?: (seatKey: string, preventScroll?: boolean) => boolean
  preventScroll?: boolean
  shouldSkip?: () => boolean
}): TowerFocusRestoreHandle {
  let cancelled = false
  let rafId = 0
  let guardTimer = 0
  const preventScroll = options.preventScroll ?? false

  const apply = (onlyIfDropped: boolean): void => {
    if (cancelled || options.shouldSkip?.()) {
      return
    }
    const officeRoot = options.getOfficeRoot()
    if (onlyIfDropped) {
      const active = document.activeElement
      if (
        active instanceof HTMLElement &&
        active !== document.body &&
        officeRoot?.contains(active)
      ) {
        return
      }
    }
    if (options.anchor?.seatKey && options.focusSeat?.(options.anchor.seatKey, preventScroll)) {
      return
    }
    const target = resolveTowerFocusElement(options.anchor, officeRoot)
    target?.focus({ preventScroll })
  }

  apply(false)
  rafId = window.requestAnimationFrame(() => apply(false))
  guardTimer = window.setTimeout(() => apply(true), POST_CLOSE_GUARD_MS)

  return {
    cancel() {
      cancelled = true
      if (rafId) {
        window.cancelAnimationFrame(rafId)
      }
      if (guardTimer) {
        window.clearTimeout(guardTimer)
      }
    }
  }
}
