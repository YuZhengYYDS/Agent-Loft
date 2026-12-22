// Single source of truth for the active vertical scroll container across wide (.tower-stage) and narrow (.tower-body) layouts.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { applyRelativeScrollDelta, type FloorSlotAnimation } from './tower-floor-motion'

const TOWER_WIDE_LAYOUT_MIN_WIDTH = 860

export type TowerScrollRootKind = 'stage' | 'body'

function isVerticallyScrollableOverflow(element: HTMLElement): boolean {
  if (typeof window === 'undefined' || typeof window.getComputedStyle !== 'function') {
    return false
  }
  const overflowY = window.getComputedStyle(element).overflowY
  return overflowY === 'auto' || overflowY === 'scroll' || overflowY === 'overlay'
}

/** Determines whether `.tower-stage` (wide >= 860px) or `.tower-body` (narrow < 860px) currently scrolls vertically. */
export function resolveTowerScrollRootKind(stage: HTMLElement): TowerScrollRootKind {
  const body = stage.closest<HTMLElement>('.tower-body')
  if (!body || body === stage) {
    return 'stage'
  }
  if (isVerticallyScrollableOverflow(stage)) {
    return 'stage'
  }
  if (isVerticallyScrollableOverflow(body)) {
    return 'body'
  }
  const shell = body.closest<HTMLElement>('.tower-shell')
  const containerWidth = shell?.clientWidth || body.clientWidth
  if (containerWidth > 0 && containerWidth < TOWER_WIDE_LAYOUT_MIN_WIDTH) {
    return 'body'
  }
  return 'stage'
}

/** Returns the active vertical scroll element for the given `.tower-stage` node. */
export function resolveTowerVerticalScrollRoot(
  stage: HTMLElement | null,
  rootKind?: TowerScrollRootKind
): HTMLElement | null {
  if (!stage) {
    return null
  }
  const kind = rootKind ?? resolveTowerScrollRootKind(stage)
  if (kind === 'body') {
    return stage.closest<HTMLElement>('.tower-body') ?? stage
  }
  return stage
}

export function measureBuildingStackHeight(stackEl: HTMLElement | null): number {
  const rectHeight = stackEl?.getBoundingClientRect().height ?? 0
  return rectHeight > 0 ? rectHeight : (stackEl?.offsetHeight ?? 0)
}

export type LocateScrollPlan = {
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

/** Tracks wide <-> narrow layout switches and returns the active vertical scroll root kind. */
export function useTowerVerticalScrollRoot(
  scrollRef: React.RefObject<HTMLDivElement | null>
): TowerScrollRootKind {
  const [scrollRootKind, setScrollRootKind] = useState<TowerScrollRootKind>('stage')

  useLayoutEffect(() => {
    const stage = scrollRef.current
    if (!stage) {
      return
    }
    const body = stage.closest<HTMLElement>('.tower-body')
    const syncRootKind = (): void => {
      const next = resolveTowerScrollRootKind(stage)
      setScrollRootKind((prev) => (prev === next ? prev : next))
    }
    syncRootKind()
    const resizeObserver =
      typeof ResizeObserver === 'function' ? new ResizeObserver(syncRootKind) : null
    resizeObserver?.observe(stage)
    if (body && body !== stage) {
      resizeObserver?.observe(body)
    }
    window.addEventListener('resize', syncRootKind)
    return () => {
      resizeObserver?.disconnect()
      window.removeEventListener('resize', syncRootKind)
    }
  }, [scrollRef])

  return scrollRootKind
}

function observeScrollStageMetrics(
  scrollEl: HTMLElement,
  onScroll: () => void,
  onResize: () => void,
  extraResizeTarget?: HTMLElement | null
): () => void {
  scrollEl.addEventListener('scroll', onScroll, { passive: true })
  const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onResize) : null
  observer?.observe(scrollEl)
  if (extraResizeTarget && extraResizeTarget !== scrollEl) {
    observer?.observe(extraResizeTarget)
  }
  return () => {
    scrollEl.removeEventListener('scroll', onScroll)
    observer?.disconnect()
  }
}

/** Tracks baseline content height and applies ground-anchored relative scrollTop deltas to the active vertical scroller. */
export function useScrollStageMetrics(
  scrollRef: React.RefObject<HTMLDivElement | null>,
  activeAnimsRef: React.RefObject<Map<number, FloorSlotAnimation>>,
  onProgrammaticScroll: (scrollTop: number) => void,
  stackHostRef?: React.RefObject<HTMLDivElement | null>,
  scrollRootKind: TowerScrollRootKind = 'stage'
): {
  syncScrollMetrics: (scrollEl: HTMLElement | null) => void
  applyScrollDelta: (
    scrollEl: HTMLElement,
    beforeTop: number,
    fallbackTop?: number,
    forceWrite?: boolean
  ) => void
  getPreCommitScrollTop: (scrollEl: HTMLElement) => number
  setTransitionAnchorLock: (scrollEl: HTMLElement | null, locked: boolean) => void
} {
  const prevMetricRef = useRef<{ rootKind: TowerScrollRootKind; height: number } | null>(null)
  const lastScrollTopRef = useRef(0)
  const lockedAnchorElRef = useRef<HTMLElement | null>(null)

  const setTransitionAnchorLock = useCallback(
    (scrollEl: HTMLElement | null, locked: boolean): void => {
      const prevLocked = lockedAnchorElRef.current
      if (!locked || !scrollEl) {
        if (prevLocked) {
          prevLocked.style.overflowAnchor = ''
          lockedAnchorElRef.current = null
        }
        return
      }
      if (prevLocked && prevLocked !== scrollEl) {
        prevLocked.style.overflowAnchor = ''
      }
      scrollEl.style.overflowAnchor = 'none'
      lockedAnchorElRef.current = scrollEl
    },
    []
  )

  const getPreCommitScrollTop = useCallback(
    (scrollEl: HTMLElement): number =>
      scrollRootKind === 'body' ? lastScrollTopRef.current : scrollEl.scrollTop,
    [scrollRootKind]
  )

  const readHeight = useCallback(
    (scrollEl: HTMLElement, rootKind: TowerScrollRootKind): number => {
      if (rootKind === 'body') {
        const stackHeight = measureBuildingStackHeight(stackHostRef?.current ?? null)
        if (stackHeight > 0) {
          return stackHeight
        }
      }
      return scrollEl.scrollHeight
    },
    [stackHostRef]
  )

  const syncScrollMetrics = useCallback(
    (scrollEl: HTMLElement | null): void => {
      if (scrollEl) {
        prevMetricRef.current = {
          rootKind: scrollRootKind,
          height: readHeight(scrollEl, scrollRootKind)
        }
        lastScrollTopRef.current = scrollEl.scrollTop
      }
    },
    [readHeight, scrollRootKind]
  )

  const applyScrollDelta = useCallback(
    (scrollEl: HTMLElement, beforeTop: number, fallbackTop?: number, forceWrite = false): void => {
      const nextHeight = readHeight(scrollEl, scrollRootKind)
      const prev = prevMetricRef.current
      if (!prev || prev.rootKind !== scrollRootKind) {
        prevMetricRef.current = { rootKind: scrollRootKind, height: nextHeight }
        lastScrollTopRef.current = scrollEl.scrollTop
        return
      }
      const synced = applyRelativeScrollDelta(
        scrollEl,
        prev.height,
        beforeTop,
        fallbackTop ?? lastScrollTopRef.current,
        nextHeight,
        forceWrite
      )
      prevMetricRef.current = { rootKind: scrollRootKind, height: synced.nextScrollHeight }
      lastScrollTopRef.current = synced.nextScrollTop
      onProgrammaticScroll(synced.nextScrollTop)
    },
    [onProgrammaticScroll, readHeight, scrollRootKind]
  )

  useEffect(() => {
    const scrollEl = resolveTowerVerticalScrollRoot(scrollRef.current, scrollRootKind)
    if (!scrollEl) {
      return () => setTransitionAnchorLock(null, false)
    }
    syncScrollMetrics(scrollEl)
    if (activeAnimsRef.current.size > 0) {
      setTransitionAnchorLock(scrollEl, true)
    }
    const stopObserving = observeScrollStageMetrics(
      scrollEl,
      () => {
        lastScrollTopRef.current = scrollEl.scrollTop
      },
      () => {
        if (activeAnimsRef.current.size === 0) {
          syncScrollMetrics(scrollEl)
        }
      },
      stackHostRef?.current
    )
    return () => {
      stopObserving()
      setTransitionAnchorLock(null, false)
    }
  }, [
    activeAnimsRef,
    scrollRef,
    scrollRootKind,
    setTransitionAnchorLock,
    stackHostRef,
    syncScrollMetrics
  ])

  return useMemo(
    () => ({ syncScrollMetrics, applyScrollDelta, getPreCommitScrollTop, setTransitionAnchorLock }),
    [applyScrollDelta, getPreCommitScrollTop, setTransitionAnchorLock, syncScrollMetrics]
  )
}
