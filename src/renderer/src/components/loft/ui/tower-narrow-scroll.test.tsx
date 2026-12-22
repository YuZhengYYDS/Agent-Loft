// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'
import type { FloorSceneHandle } from '../scene/tower-scene-contract'
import { sampleTowerView } from '../tower-sample-view'
import type { FloorSlotAnimation } from './tower-floor-motion'
import {
  resolveTowerScrollRootKind,
  resolveTowerVerticalScrollRoot,
  useScrollStageMetrics
} from './tower-scroll-root'
import { useTowerActiveLocate } from './use-tower-active-locate'
import { useTowerFloorChoreography } from './use-tower-floor-choreography'
import { useTowerFloorVirtualization } from './use-tower-floor-visibility'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

function buildTowerDom(): {
  body: HTMLDivElement
  stage: HTMLDivElement
  stack: HTMLDivElement
  badge: HTMLDivElement
  cleanupDom: () => void
} {
  const body = document.createElement('div')
  body.className = 'tower-body'
  const stage = document.createElement('div')
  stage.className = 'tower-stage'
  const stack = document.createElement('div')
  const badge = document.createElement('div')
  badge.className = 'tower-side-panel'
  stage.appendChild(stack)
  body.appendChild(stage)
  body.appendChild(badge)
  document.body.appendChild(body)
  return {
    body,
    stage,
    stack,
    badge,
    cleanupDom: () => body.remove()
  }
}

describe('Rule 9 & 9a: active vertical scroll root selection and narrow-layout off-screen visibility', () => {
  it('selects .tower-stage in wide layout, .tower-body in narrow layout, rebuilds observers on wide -> narrow -> wide, and allows empty visibleFloors when scrolled off-screen', () => {
    const originalIO = globalThis.IntersectionObserver
    const originalRO = globalThis.ResizeObserver

    type ObservedRecord = {
      root: Element | Document | null
      rootMargin: string
      callback: IntersectionObserverCallback
      targets: Element[]
      disconnected: boolean
      instance: IntersectionObserver | null
    }
    const ioInstances: ObservedRecord[] = []
    const resizeEntries: { callback: ResizeObserverCallback; observer: ResizeObserver }[] = []

    class FakeIntersectionObserver implements IntersectionObserver {
      readonly root: Element | Document | null
      readonly rootMargin: string
      readonly scrollMargin = '0px'
      readonly thresholds: readonly number[]
      private readonly record: ObservedRecord

      constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
        this.root = options?.root ?? null
        this.rootMargin = options?.rootMargin ?? '0px'
        this.thresholds = Array.isArray(options?.threshold)
          ? options.threshold
          : [options?.threshold ?? 0]
        this.record = {
          root: this.root,
          rootMargin: this.rootMargin,
          callback,
          targets: [],
          disconnected: false,
          instance: this
        }
        ioInstances.push(this.record)
      }
      observe(target: Element): void {
        this.record.targets.push(target)
      }
      unobserve(): void {}
      disconnect(): void {
        this.record.disconnected = true
      }
      takeRecords(): IntersectionObserverEntry[] {
        return []
      }
    }

    class FakeResizeObserver implements ResizeObserver {
      constructor(callback: ResizeObserverCallback) {
        resizeEntries.push({ callback, observer: this })
      }
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    }

    globalThis.IntersectionObserver = FakeIntersectionObserver
    globalThis.ResizeObserver = FakeResizeObserver

    const { body, stage, stack, cleanupDom } = buildTowerDom()
    try {
      const view = sampleTowerView({ regular: 25, language: 'en' })
      const floorElements = new Map<string, HTMLDivElement>()
      for (const floor of view.floors) {
        const el = document.createElement('div')
        el.dataset.towerFloorKind = floor.kind
        el.dataset.towerFloor = String(floor.floor)
        stack.appendChild(el)
        floorElements.set(floor.kind === 'commander' ? 'commander' : `regular-${floor.floor}`, el)
      }

      // 1. Wide layout: .tower-stage scrolls vertically
      body.style.overflowY = 'hidden'
      stage.style.overflowY = 'auto'
      expect(resolveTowerScrollRootKind(stage)).toBe('stage')
      expect(resolveTowerVerticalScrollRoot(stage)).toBe(stage)

      const scrollRef = { current: stage }
      const floorElementsRef = { current: floorElements }
      const { result, unmount } = renderHook(() =>
        useTowerFloorVirtualization(scrollRef, floorElementsRef, view.floors)
      )

      const wideObservers = ioInstances.filter((entry) => !entry.disconnected)
      expect(wideObservers).toHaveLength(2)
      expect(wideObservers.every((entry) => entry.root === stage)).toBe(true)

      // 2. Switch wide -> narrow: .tower-body scrolls vertically
      body.style.overflowY = 'auto'
      stage.style.overflowY = 'hidden'
      expect(resolveTowerScrollRootKind(stage)).toBe('body')
      expect(resolveTowerVerticalScrollRoot(stage)).toBe(body)
      const snapshot1 = [...resizeEntries]
      act(() => {
        for (const item of snapshot1) {
          item.callback([], item.observer)
        }
      })

      expect(wideObservers.every((entry) => entry.disconnected)).toBe(true)
      const narrowObservers = ioInstances.filter((entry) => !entry.disconnected)
      expect(narrowObservers).toHaveLength(2)
      expect(narrowObservers.every((entry) => entry.root === body)).toBe(true)

      // Scrolled completely past building to badge: 0 floors intersect .tower-body -> empty visibleFloors & mountedFloors (NOT top-4 fallback)
      const nonEmptyRect = new DOMRectReadOnly(0, -1000, 384, 160)
      act(() => {
        for (const obs of narrowObservers) {
          const entries: IntersectionObserverEntry[] = obs.targets.map((target) => ({
            boundingClientRect: nonEmptyRect,
            intersectionRatio: 0,
            intersectionRect: new DOMRectReadOnly(0, 0, 0, 0),
            isIntersecting: false,
            rootBounds: null,
            target,
            time: 0
          }))
          obs.callback(entries, obs.instance!)
        }
      })
      expect(result.current.visibleFloors.size).toBe(0)
      expect(result.current.mountedFloors.size).toBe(0)

      // Scrolling back up restores only intersecting floors
      act(() => {
        for (const obs of narrowObservers) {
          const entries: IntersectionObserverEntry[] = obs.targets.map((target) => {
            const isTopTwo =
              target.getAttribute('data-tower-floor') === '6' ||
              target.getAttribute('data-tower-floor') === '5'
            return {
              boundingClientRect: nonEmptyRect,
              intersectionRatio: isTopTwo ? 1 : 0,
              intersectionRect: isTopTwo ? nonEmptyRect : new DOMRectReadOnly(0, 0, 0, 0),
              isIntersecting: isTopTwo,
              rootBounds: null,
              target,
              time: 1
            }
          })
          obs.callback(entries, obs.instance!)
        }
      })
      expect([...result.current.visibleFloors].sort()).toEqual(['commander', 'regular-5'])

      // 3. Switch narrow -> wide: observers rebuild onto .tower-stage
      body.style.overflowY = 'hidden'
      stage.style.overflowY = 'auto'
      expect(resolveTowerScrollRootKind(stage)).toBe('stage')
      const snapshot2 = [...resizeEntries]
      act(() => {
        for (const item of snapshot2) {
          item.callback([], item.observer)
        }
      })

      expect(narrowObservers.every((entry) => entry.disconnected)).toBe(true)
      const restoredWideObservers = ioInstances.filter((entry) => !entry.disconnected)
      expect(restoredWideObservers).toHaveLength(2)
      expect(restoredWideObservers.every((entry) => entry.root === stage)).toBe(true)

      unmount()
    } finally {
      cleanupDom()
      globalThis.IntersectionObserver = originalIO
      globalThis.ResizeObserver = originalRO
    }
  })
})

describe('Rule 9b: narrow-layout ground anchoring uses building stack height delta on .tower-body', () => {
  it('compensates .tower-body.scrollTop by exact building delta (+160) even when badge grows simultaneously (+106)', () => {
    const { body, stage, stack, cleanupDom } = buildTowerDom()
    try {
      body.style.overflowY = 'auto'
      stage.style.overflowY = 'hidden'

      let bodyScrollHeight = 903
      let stackHeight = 420
      Object.defineProperty(body, 'scrollHeight', {
        configurable: true,
        get: () => bodyScrollHeight
      })
      Object.defineProperty(body, 'clientHeight', {
        configurable: true,
        get: () => 287
      })
      vi.spyOn(stack, 'getBoundingClientRect').mockImplementation(
        () => new DOMRect(0, 0, 384, stackHeight)
      )

      body.scrollTop = 175
      const scrollRef = { current: stage }
      const stackHostRef = { current: stack }
      const activeAnimsRef = { current: new Map<number, FloorSlotAnimation>() }
      const onProgrammaticScroll = vi.fn()

      const { result, unmount } = renderHook(() =>
        useScrollStageMetrics(scrollRef, activeAnimsRef, onProgrammaticScroll, stackHostRef, 'body')
      )

      // Expand 2F (+160) while badge panel simultaneously grows (+106 => body.scrollHeight +266)
      stackHeight = 580
      bodyScrollHeight = 1169
      act(() => {
        result.current.applyScrollDelta(body, 175, 175)
      })

      // Must shift by +160 (building delta), NEVER +266 (body.scrollHeight delta)
      expect(body.scrollTop).toBe(335)
      expect(stage.scrollTop).toBe(0)
      expect(onProgrammaticScroll).toHaveBeenCalledWith(335)

      // Contract 2F (-160) while badge simultaneously shrinks (-50 => body.scrollHeight -210)
      stackHeight = 420
      bodyScrollHeight = 959
      act(() => {
        result.current.applyScrollDelta(body, 335, 335)
      })
      expect(body.scrollTop).toBe(175)

      unmount()
    } finally {
      cleanupDom()
    }
  })
})

describe('Rule 9c: active-locate cancellation listeners attach to active scroll root (.tower-body in narrow layout)', () => {
  it.each([
    {
      name: 'wheel on badge panel inside .tower-body',
      trigger: (body: HTMLElement, badge: HTMLElement) => {
        badge.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: 120 }))
        expect(body.contains(badge)).toBe(true)
      }
    },
    {
      name: 'wheel on right scrollbar gutter of .tower-body',
      trigger: (body: HTMLElement) => {
        body.dispatchEvent(new WheelEvent('wheel', { bubbles: true, deltaY: 120 }))
      }
    },
    {
      name: 'pointerdown on .tower-body scrollbar thumb',
      trigger: (body: HTMLElement) => {
        body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
      }
    },
    {
      name: 'keyboard PageDown inside .tower-body',
      trigger: (_body: HTMLElement, badge: HTMLElement) => {
        badge.dispatchEvent(new KeyboardEvent('keydown', { key: 'PageDown', bubbles: true }))
      }
    },
    {
      name: 'touchstart on .tower-body',
      trigger: (body: HTMLElement) => {
        body.dispatchEvent(new Event('touchstart', { bubbles: true }))
      }
    },
    {
      name: 'external scroll delta > 2px on .tower-body',
      trigger: (body: HTMLElement) => {
        body.scrollTop = 745
        body.dispatchEvent(new Event('scroll'))
      }
    }
  ])('cancels pending active-locate on $name so settlement never yanks back', ({ trigger }) => {
    const { body, stage, stack, badge, cleanupDom } = buildTowerDom()
    try {
      body.style.overflowY = 'auto'
      stage.style.overflowY = 'hidden'
      body.scrollTop = 198

      const view = sampleTowerView({ regular: 6, language: 'en' })
      const floorEl = document.createElement('div')
      const scrollIntoView = vi.fn()
      floorEl.scrollIntoView = scrollIntoView
      stack.appendChild(floorEl)

      const floorElementsRef = { current: new Map([['regular-1', floorEl]]) }
      const floorsRef = { current: view.floors }
      const scrollRef = { current: stage }

      const { result, unmount } = renderHook(() =>
        useTowerActiveLocate({
          scrollRef,
          scrollRootKind: 'body',
          floorElementsRef,
          floorsRef,
          ensureFloorsMounted: () => {},
          animate: true,
          hasActiveAnimations: () => true
        })
      )

      act(() => {
        result.current.locateFloor(1, null)
      })
      expect(scrollIntoView).toHaveBeenCalledTimes(1)

      // Programmatic rAF scroll compensation must NOT cancel pending locate
      body.scrollTop = 230
      act(() => {
        result.current.notifyProgrammaticScroll(230)
        body.dispatchEvent(new Event('scroll'))
      })

      // User scroll interaction cancels pending locate
      act(() => {
        trigger(body, badge)
      })

      // Settlement must NOT yank viewport back
      act(() => {
        result.current.callbacks.onAnimationsSettled()
      })
      expect(scrollIntoView).toHaveBeenCalledTimes(1)

      unmount()
    } finally {
      cleanupDom()
    }
  })

  it('preserves settlement correction when only programmatic scroll occurs (no-scroll control)', () => {
    const { body, stage, stack, cleanupDom } = buildTowerDom()
    try {
      body.style.overflowY = 'auto'
      stage.style.overflowY = 'hidden'
      body.scrollTop = 198

      const view = sampleTowerView({ regular: 6, language: 'en' })
      const floorEl = document.createElement('div')
      const scrollIntoView = vi.fn()
      floorEl.scrollIntoView = scrollIntoView
      stack.appendChild(floorEl)

      const floorElementsRef = { current: new Map([['regular-1', floorEl]]) }
      const floorsRef = { current: view.floors }
      const scrollRef = { current: stage }

      const { result, unmount } = renderHook(() =>
        useTowerActiveLocate({
          scrollRef,
          scrollRootKind: 'body',
          floorElementsRef,
          floorsRef,
          ensureFloorsMounted: () => {},
          animate: true,
          hasActiveAnimations: () => true
        })
      )

      act(() => {
        result.current.locateFloor(1, null)
      })
      expect(scrollIntoView).toHaveBeenCalledTimes(1)

      // Programmatic ground-anchor compensation keeps pending locate intact
      body.scrollTop = 358
      act(() => {
        result.current.notifyProgrammaticScroll(358)
        body.dispatchEvent(new Event('scroll'))
      })

      // Settlement runs post-settlement alignment once
      act(() => {
        result.current.callbacks.onAnimationsSettled()
      })
      expect(scrollIntoView).toHaveBeenCalledTimes(2)

      unmount()
    } finally {
      cleanupDom()
    }
  })
})

describe('Rule 9b addendum: time-scoped overflow-anchor lock and 1x pre-commit compensation', () => {
  it('applies strictly 1x compensation (290 -> 450, never 610) when browser scroll anchoring already shifted scrollTop on animate=false commit, and restores overflowAnchor', () => {
    const { body, stage, stack, cleanupDom } = buildTowerDom()
    try {
      body.style.overflowY = 'auto'
      stage.style.overflowY = 'hidden'
      let stackHeight = 388
      Object.defineProperty(body, 'scrollHeight', {
        configurable: true,
        get: () => 903 + (stackHeight - 388)
      })
      Object.defineProperty(body, 'clientHeight', { configurable: true, get: () => 287 })
      vi.spyOn(stack, 'getBoundingClientRect').mockImplementation(
        () => new DOMRect(0, 0, 384, stackHeight)
      )

      body.scrollTop = 290
      const scrollRef = { current: stage }
      const stackHostRef = { current: stack }
      const activeAnimsRef = { current: new Map<number, FloorSlotAnimation>() }
      const onProgrammaticScroll = vi.fn()

      const { result, unmount } = renderHook(() =>
        useScrollStageMetrics(scrollRef, activeAnimsRef, onProgrammaticScroll, stackHostRef, 'body')
      )

      // Browser scroll anchoring shifts body.scrollTop from 290 -> 450 during animate=false commit (+160 floor)
      stackHeight = 548
      body.scrollTop = 450

      act(() => {
        const preCommitTop = result.current.getPreCommitScrollTop(body)
        expect(preCommitTop).toBe(290)
        result.current.setTransitionAnchorLock(body, true)
        expect(body.style.overflowAnchor).toBe('none')
        result.current.applyScrollDelta(body, preCommitTop, preCommitTop, true)
        result.current.setTransitionAnchorLock(null, false)
      })

      expect(body.scrollTop).toBe(450)
      expect(body.style.overflowAnchor).toBe('')
      unmount()
    } finally {
      cleanupDom()
    }
  })

  it('restores pre-commit scrollTop=101 at animated t=0 when commit shifted scrollTop -> 0, then advances to 261 and releases lock on unmount', () => {
    const { body, stage, stack, cleanupDom } = buildTowerDom()
    try {
      body.style.overflowY = 'auto'
      stage.style.overflowY = 'hidden'
      let stackHeight = 388
      Object.defineProperty(body, 'scrollHeight', {
        configurable: true,
        get: () => 903 + (stackHeight - 388)
      })
      Object.defineProperty(body, 'clientHeight', { configurable: true, get: () => 287 })
      vi.spyOn(stack, 'getBoundingClientRect').mockImplementation(
        () => new DOMRect(0, 0, 384, stackHeight)
      )

      body.scrollTop = 101
      const scrollRef = { current: stage }
      const stackHostRef = { current: stack }
      const activeAnimsRef = { current: new Map<number, FloorSlotAnimation>() }
      const onProgrammaticScroll = vi.fn()

      const { result, unmount } = renderHook(() =>
        useScrollStageMetrics(scrollRef, activeAnimsRef, onProgrammaticScroll, stackHostRef, 'body')
      )

      // Animated t=0: slot height reset to 0px (stackHeight still 388), commit anchoring had dropped scrollTop 101 -> 0
      body.scrollTop = 0
      act(() => {
        const preCommitTop = result.current.getPreCommitScrollTop(body)
        expect(preCommitTop).toBe(101)
        result.current.setTransitionAnchorLock(body, true)
        result.current.applyScrollDelta(body, preCommitTop, preCommitTop, true)
      })
      expect(body.scrollTop).toBe(101)
      expect(body.style.overflowAnchor).toBe('none')

      // rAF grows 2F from 0 -> 160px
      stackHeight = 548
      act(() => {
        result.current.applyScrollDelta(body, 101, 101)
      })
      expect(body.scrollTop).toBe(261)

      // Unmount must always clear overflow-anchor lock
      unmount()
      expect(body.style.overflowAnchor).toBe('')
    } finally {
      cleanupDom()
    }
  })
})

describe('Rule 9a addendum: app-initiated navigation pre-mounts target viewport neighborhood and jumps directly when far', () => {
  it('synchronously pre-mounts target floor plus viewport neighbors before scrolling and uses auto for far jumps vs smooth for mounted targets', () => {
    const { body, stage, stack, cleanupDom } = buildTowerDom()
    try {
      body.style.overflowY = 'auto'
      stage.style.overflowY = 'hidden'
      const view = sampleTowerView({ regular: 101, language: 'en' })
      const floorElements = new Map<string, HTMLDivElement>()
      const calls: { step: string; detail: unknown }[] = []

      Object.defineProperty(body, 'clientHeight', { configurable: true, get: () => 287 })
      Object.defineProperty(body, 'scrollHeight', { configurable: true, get: () => 4000 })
      vi.spyOn(body, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 100, 560, 287))

      view.floors.forEach((floor, idx) => {
        const key = floor.kind === 'commander' ? 'commander' : `regular-${floor.floor}`
        const el = document.createElement('div')
        el.dataset.towerFloorKind = floor.kind
        el.dataset.towerFloor = String(floor.floor)
        const top = 100 + idx * 160
        vi.spyOn(el, 'getBoundingClientRect').mockImplementation(
          () => new DOMRect(0, top - body.scrollTop, 384, 160)
        )
        el.scrollIntoView = vi.fn((arg?: boolean | ScrollIntoViewOptions) => {
          calls.push({ step: 'scrollIntoView', detail: { key, arg } })
        })
        stack.appendChild(el)
        floorElements.set(key, el)
      })

      body.scrollTop = 3200
      const mountedSet = new Set<string>(['regular-1', 'regular-2', 'regular-3'])
      const ensureFloorsMounted = vi.fn((keys: readonly string[], sync?: boolean) => {
        calls.push({ step: 'ensureFloorsMounted', detail: { keys: [...keys], sync } })
        for (const k of keys) {
          mountedSet.add(k)
        }
      })

      const scrollRef = { current: stage }
      const floorElementsRef = { current: floorElements }
      const floorsRef = { current: view.floors }

      const { result, unmount } = renderHook(() =>
        useTowerActiveLocate({
          scrollRef,
          scrollRootKind: 'body',
          floorElementsRef,
          floorsRef,
          ensureFloorsMounted,
          isFloorMounted: (key) => mountedSet.has(key),
          animate: true,
          hasActiveAnimations: () => false
        })
      )

      // 1. Far jump to unmounted 21F: pre-mounts target + neighbors (22F, 21F, 20F, ...) BEFORE scrollIntoView with behavior:'auto'
      act(() => {
        result.current.locateFloor(21, null)
      })
      expect(calls[0]?.step).toBe('ensureFloorsMounted')
      expect(calls[1]?.step).toBe('scrollIntoView')
      expect(ensureFloorsMounted).toHaveBeenCalledWith(
        expect.arrayContaining(['commander', 'regular-21', 'regular-20']),
        true
      )
      expect(calls[1]?.detail).toEqual({
        key: 'regular-21',
        arg: { block: 'nearest', behavior: 'auto' }
      })

      // 2. Short jump to already-mounted 20F preserves behavior:'smooth'
      calls.length = 0
      act(() => {
        result.current.locateFloor(20, null)
      })
      expect(calls.at(-1)?.detail).toEqual({
        key: 'regular-20',
        arg: { block: 'nearest', behavior: 'smooth' }
      })

      // 3. Rapid consecutive PageUp steps from 1F -> 12F pre-mount upper neighbor (floor + 1) BEFORE every scroll
      mountedSet.clear()
      mountedSet.add('regular-1')
      mountedSet.add('regular-2')
      mountedSet.add('regular-3')
      body.scrollTop = 3200
      for (let targetFloor = 2; targetFloor <= 12; targetFloor += 1) {
        ensureFloorsMounted.mockClear()
        act(() => {
          result.current.locateFloor(targetFloor, null)
        })
        expect(ensureFloorsMounted).toHaveBeenCalledWith(
          expect.arrayContaining([`regular-${targetFloor}`, `regular-${targetFloor + 1}`]),
          true
        )
      }

      unmount()
    } finally {
      cleanupDom()
    }
  })

  it('preserves 1x wide-layout bottom contraction when browser already clamped scrollTop on animate=false (695->375, 375->55, 491->171)', () => {
    const cases = [
      { prevHeight: 1495, nextHeight: 1175, clientHeight: 800, startTop: 695, expectedTop: 375 },
      { prevHeight: 1175, nextHeight: 855, clientHeight: 800, startTop: 375, expectedTop: 55 },
      { prevHeight: 1515, nextHeight: 1195, clientHeight: 1024, startTop: 491, expectedTop: 171 }
    ]
    for (const c of cases) {
      const { stage, stack, cleanupDom } = buildTowerDom()
      try {
        let stageScrollHeight = c.prevHeight
        let stageScrollTop = 0
        Object.defineProperty(stage, 'clientHeight', {
          configurable: true,
          get: () => c.clientHeight
        })
        Object.defineProperty(stage, 'scrollHeight', {
          configurable: true,
          get: () => stageScrollHeight
        })
        Object.defineProperty(stage, 'scrollTop', {
          configurable: true,
          get: () => stageScrollTop,
          set: (v: number) => {
            const max = Math.max(0, stageScrollHeight - c.clientHeight)
            stageScrollTop = Math.max(0, Math.min(v, max))
          }
        })

        const view11 = sampleTowerView({ regular: 11, commander: true })
        const view10 = sampleTowerView({ regular: 10, commander: true })
        const activeAnimsRef = { current: new Map<number, FloorSlotAnimation>() }
        const scrollRef = { current: stage }
        const stackHostRef = { current: stack }
        const floorElementsRef = { current: new Map<string, HTMLDivElement>() }
        const contractingElementsRef = { current: new Map<number, HTMLDivElement>() }
        const floorHandlesRef = { current: new Map<number, FloorSceneHandle>() }

        const { rerender, unmount } = renderHook(
          ({ floors }: { floors: typeof view11.floors }) =>
            useTowerFloorChoreography({
              floors,
              animate: false,
              floorCssHeight: 320,
              scrollRef,
              stackHostRef,
              scrollRootKind: 'stage',
              floorElementsRef,
              contractingElementsRef,
              floorHandlesRef,
              activeAnimsRef,
              ensureFloorsMounted: vi.fn(),
              locateCallbacks: {
                onProgrammaticScroll: vi.fn(),
                onAnimationsSettled: vi.fn(),
                onClearPendingLocate: vi.fn()
              }
            }),
          { initialProps: { floors: view11.floors } }
        )

        // User scrolls to the bottom of the wide stage (fires scroll event -> lastScrollTopRef = startTop)
        stage.scrollTop = c.startTop
        act(() => {
          stage.dispatchEvent(new Event('scroll'))
        })
        expect(stage.scrollTop).toBe(c.startTop)

        // React removes the contracted floor during commit -> browser clamps stage.scrollTop to newMax before useLayoutEffect
        stageScrollHeight = c.nextHeight
        stageScrollTop = Math.min(stageScrollTop, c.nextHeight - c.clientHeight)
        expect(stage.scrollTop).toBe(c.expectedTop)

        rerender({ floors: view10.floors })

        // Must stay at expectedTop (1x delta from pre-commit startTop), NEVER subtracted a second time
        expect(stage.scrollTop).toBe(c.expectedTop)
        unmount()
      } finally {
        cleanupDom()
      }
    }
  })

  it('aligns focusSeat nameplate inside scroll viewport and pre-mounts neighbors when floor is taller than viewport', () => {
    const { stage, cleanupDom } = buildTowerDom()
    try {
      const view = sampleTowerView({ regular: 25, commander: true })
      const floorElements = new Map<string, HTMLDivElement>()
      const calls: { step: string; scrollTop: number; keys?: readonly string[] }[] = []

      Object.defineProperty(stage, 'clientHeight', { configurable: true, value: 200 })
      Object.defineProperty(stage, 'scrollHeight', { configurable: true, value: 2600 })
      stage.getBoundingClientRect = () => new DOMRect(0, 60, 1200, 200)
      let currentTop = 0
      Object.defineProperty(stage, 'scrollTop', {
        configurable: true,
        get: () => currentTop,
        set: (v: number) => {
          currentTop = Math.max(0, Math.min(2400, v))
          calls.push({ step: 'setScrollTop', scrollTop: currentTop })
        }
      })

      view.floors.forEach((floor, idx) => {
        const key = floor.kind === 'commander' ? 'commander' : `regular-${floor.floor}`
        const el = document.createElement('div')
        const top = idx * 320
        el.getBoundingClientRect = () => new DOMRect(0, 60 + top - currentTop, 768, 320)
        floorElements.set(key, el)
      })

      const ensureFloorsMounted = vi.fn((keys: readonly string[]) => {
        calls.push({ step: 'ensureFloorsMounted', scrollTop: currentTop, keys })
      })

      const { result, unmount } = renderHook(() =>
        useTowerActiveLocate({
          scrollRef: { current: stage },
          scrollRootKind: 'stage',
          floorElementsRef: { current: floorElements },
          floorsRef: { current: view.floors },
          ensureFloorsMounted,
          isFloorMounted: () => true,
          animate: false,
          hasActiveAnimations: () => false
        })
      )

      // 1. Moving DOWN to floor 3 (top=960..1280) with lower-row plate at 1270..1290 (> floor bottom 1280):
      const lowerPlate = document.createElement('span')
      lowerPlate.getBoundingClientRect = () => new DOMRect(100, 60 + 1270 - currentTop, 80, 20)
      act(() => {
        result.current.locateFloor(3, null, lowerPlate)
      })
      expect(calls[0]?.step).toBe('ensureFloorsMounted')
      expect(calls[1]?.step).toBe('setScrollTop')
      // Plate bottom 1290 - clientHeight 200 = 1090 -> plate sits at [180, 200] inside [0, 200]
      expect(stage.scrollTop).toBe(1090)
      const lowerRect = lowerPlate.getBoundingClientRect()
      expect(lowerRect.top).toBeGreaterThanOrEqual(60)
      expect(lowerRect.bottom).toBeLessThanOrEqual(260)

      // 2. Moving UP to upper-row plate on the SAME tall floor 3 (plate at 1010..1030, above viewport 1090):
      calls.length = 0
      const upperPlate = document.createElement('span')
      upperPlate.getBoundingClientRect = () => new DOMRect(100, 60 + 1010 - currentTop, 80, 20)
      act(() => {
        result.current.locateFloor(3, null, upperPlate)
      })
      expect(calls[0]?.step).toBe('ensureFloorsMounted')
      expect(stage.scrollTop).toBe(960)
      const upperRect = upperPlate.getBoundingClientRect()
      expect(upperRect.top).toBeGreaterThanOrEqual(60)
      expect(upperRect.bottom).toBeLessThanOrEqual(260)

      // 3. Moving UP from floor 2 (scrollTop=1400) to lower-row plate on tall floor 3 (1270..1290):
      // Floor-only nearest would align to floorTop=960 (clipping 1270..1290 below 1160); plate adjustment shifts to 1090.
      currentTop = 1400
      calls.length = 0
      act(() => {
        result.current.locateFloor(3, null, lowerPlate)
      })
      expect(calls[0]?.step).toBe('ensureFloorsMounted')
      expect(stage.scrollTop).toBe(1090)
      const upLowerRect = lowerPlate.getBoundingClientRect()
      expect(upLowerRect.top).toBeGreaterThanOrEqual(60)
      expect(upLowerRect.bottom).toBeLessThanOrEqual(260)

      unmount()
    } finally {
      cleanupDom()
    }
  })

  it('aligns focusSeat nameplate horizontally inside .tower-stage when stage overflows horizontally (narrow zoomed 1x)', () => {
    const { body, stage, cleanupDom } = buildTowerDom()
    try {
      const view = sampleTowerView({ regular: 10, commander: true })
      const floorElements = new Map<string, HTMLDivElement>()

      Object.defineProperty(body, 'clientHeight', { configurable: true, value: 180 })
      Object.defineProperty(body, 'scrollHeight', { configurable: true, value: 900 })
      body.getBoundingClientRect = () => new DOMRect(0, 60, 347, 180)
      let currentTop = 0
      Object.defineProperty(body, 'scrollTop', {
        configurable: true,
        get: () => currentTop,
        set: (v: number) => {
          currentTop = Math.max(0, Math.min(720, v))
        }
      })

      // .tower-stage is narrower than 384px floor -> horizontal overflow (maxScrollLeft = 64)
      Object.defineProperty(stage, 'clientWidth', { configurable: true, value: 320 })
      Object.defineProperty(stage, 'scrollWidth', { configurable: true, value: 384 })
      stage.getBoundingClientRect = () => new DOMRect(12, 60, 320, 900)
      let currentLeft = 0
      Object.defineProperty(stage, 'scrollLeft', {
        configurable: true,
        get: () => currentLeft,
        set: (v: number) => {
          currentLeft = Math.max(0, Math.min(64, v))
        }
      })

      view.floors.forEach((floor, idx) => {
        const key = floor.kind === 'commander' ? 'commander' : `regular-${floor.floor}`
        const el = document.createElement('div')
        const top = idx * 160
        el.getBoundingClientRect = () =>
          new DOMRect(12 - currentLeft, 60 + top - currentTop, 384, 160)
        floorElements.set(key, el)
      })

      const { result, unmount } = renderHook(() =>
        useTowerActiveLocate({
          scrollRef: { current: stage },
          scrollRootKind: 'body',
          floorElementsRef: { current: floorElements },
          floorsRef: { current: view.floors },
          ensureFloorsMounted: vi.fn(),
          isFloorMounted: () => true,
          animate: false,
          hasActiveAnimations: () => false
        })
      )

      // 1. Focus rightmost seat plate (left=310, width=44 -> right=354 > clientWidth 320)
      const rightPlate = document.createElement('span')
      rightPlate.getBoundingClientRect = () =>
        new DOMRect(12 + 310 - currentLeft, 60 + 240 - currentTop, 44, 12)
      act(() => {
        result.current.locateFloor(1, null, rightPlate)
      })
      expect(stage.scrollLeft).toBe(34)
      const rr = rightPlate.getBoundingClientRect()
      expect(rr.left).toBeGreaterThanOrEqual(12)
      expect(rr.right).toBeLessThanOrEqual(332)

      // 2. Focus leftmost seat plate (left=18, width=44) while stage is scrolled right (scrollLeft=34)
      const leftPlate = document.createElement('span')
      leftPlate.getBoundingClientRect = () =>
        new DOMRect(12 + 18 - currentLeft, 60 + 240 - currentTop, 44, 12)
      act(() => {
        result.current.locateFloor(1, null, leftPlate)
      })
      expect(stage.scrollLeft).toBe(18)
      const lr = leftPlate.getBoundingClientRect()
      expect(lr.left).toBeGreaterThanOrEqual(12)
      expect(lr.right).toBeLessThanOrEqual(332)

      unmount()
    } finally {
      cleanupDom()
    }
  })
})
