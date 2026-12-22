// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'
import { sampleTowerView } from '../tower-sample-view'
import type { FloorSlotAnimation } from './tower-floor-motion'
import {
  resolveTowerScrollRootKind,
  resolveTowerVerticalScrollRoot,
  useScrollStageMetrics
} from './tower-scroll-root'
import { useTowerActiveLocate } from './use-tower-active-locate'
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
