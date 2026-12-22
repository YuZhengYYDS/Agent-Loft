// @vitest-environment happy-dom
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { Dialog } from '@/components/ui/dialog'
import { TooltipProvider } from '@/components/ui/tooltip'
import { pixelPeople } from '@/lib/pixel-people/pixel-people'
import { BOT_CREATED_STATUS_LABEL } from '../../../../../shared/bot-created-kickoff'
import type { SceneOptions, TowerSceneModule } from '../scene/tower-scene-contract'
import { towerScene } from '../scene/tower-scene'
import { sampleTowerActions, sampleTowerView } from '../tower-sample-view'
import { TowerMemberDetails } from './TowerMemberDetails'
import { TowerShell } from './TowerShell'
import { TowerViewport } from './TowerViewport'
import { resetTowerPreferencesCacheForTests } from './tower-preferences'

vi.mock('@/i18n/use-translate', () => ({
  useTranslate: () => (key: string, fallback?: string) => {
    if (key === 'tower.details.gettingSetUp') {
      return '正在准备'
    }
    if (key === 'tower.details.noCurrentTask') {
      return '暂无'
    }
    if (key === 'bots.chats.home') {
      return '主聊天'
    }
    if (key === 'tower.session.originGroup') {
      return '群聊'
    }
    if (key === 'tower.session.originWorker') {
      return '工作者'
    }
    return fallback ?? key
  },
  useIntlLocale: () => 'zh-CN'
}))

const ORIGINAL_DPR_DESCRIPTOR = Object.getOwnPropertyDescriptor(window, 'devicePixelRatio')

afterEach(() => {
  vi.useRealTimers()
  if (ORIGINAL_DPR_DESCRIPTOR) {
    Object.defineProperty(window, 'devicePixelRatio', ORIGINAL_DPR_DESCRIPTOR)
  }
  cleanup()
  vi.restoreAllMocks()
})

describe('TowerMemberDetails BOT_CREATED_STATUS_LABEL localization', () => {
  it('localizes BOT_CREATED_STATUS_LABEL across current task, recentTasks, and TowerCommanderBoard while keeping custom titles and collab event titles unchanged', () => {
    const view = sampleTowerView({ regular: 4, language: 'zh' })
    const commander = view.members.find((m) => m.isCommander)!
    const nameMap = new Map(view.members.map((m) => [m.memberId, m.name]))

    const { rerender, getAllByText, getByText } = render(
      <TowerMemberDetails
        member={{
          ...commander,
          task: BOT_CREATED_STATUS_LABEL,
          recentTasks: [
            {
              id: 'rt-setup',
              title: BOT_CREATED_STATUS_LABEL,
              state: 'running',
              assigneeMemberId: commander.memberId,
              assigneeLabel: commander.name,
              source: 'bot-item',
              at: Date.now()
            }
          ]
        }}
        members={view.members}
        commanderBoard={{
          coordinating: [
            {
              id: 'cb-setup',
              title: BOT_CREATED_STATUS_LABEL,
              state: 'running',
              assigneeMemberId: commander.memberId,
              assigneeLabel: commander.name,
              source: 'bot-item',
              at: Date.now()
            }
          ],
          subtasks: null,
          failed: null,
          completed: null,
          dispatches: null,
          events: [
            {
              id: 'ev-verbatim',
              kind: 'dispatch',
              at: Date.now(),
              fromMemberId: commander.memberId,
              toMemberId: view.members[1].memberId,
              title: BOT_CREATED_STATUS_LABEL,
              evidence: 'orchestration-message'
            }
          ]
        }}
        liveEvents={[]}
        memberNameById={nameMap}
        sessionClosedNotice={false}
        notice={null}
        onOpenSession={() => {}}
        onOpenHome={() => {}}
        onSelectMember={() => {}}
      />
    )
    // All 3 task surfaces localized: current task + recentTasks + commander board task list
    expect(getAllByText('正在准备')).toHaveLength(3)
    // Collaboration event.title remains untouched verbatim
    expect(getByText(BOT_CREATED_STATUS_LABEL)).toBeTruthy()

    rerender(
      <TowerMemberDetails
        member={{ ...commander, task: 'Implement DPR listener', recentTasks: [] }}
        members={view.members}
        commanderBoard={null}
        liveEvents={[]}
        memberNameById={nameMap}
        sessionClosedNotice={false}
        notice={null}
        onOpenSession={() => {}}
        onOpenHome={() => {}}
        onSelectMember={() => {}}
      />
    )
    expect(getByText('Implement DPR listener')).toBeTruthy()
  })

  it('renders muted tower.details.noCurrentTask when task is null with workspace, and omits it when task is non-empty', () => {
    const view = sampleTowerView({ regular: 4, language: 'zh' })
    const member = view.members[1]
    const nameMap = new Map(view.members.map((m) => [m.memberId, m.name]))

    const { rerender, getByText, queryByText } = render(
      <TowerMemberDetails
        member={{ ...member, task: null, workspace: 'ws-empty-task-check', sessions: [] }}
        members={view.members}
        commanderBoard={null}
        liveEvents={[]}
        memberNameById={nameMap}
        sessionClosedNotice={false}
        notice={null}
        onOpenSession={() => {}}
        onOpenHome={() => {}}
        onSelectMember={() => {}}
      />
    )
    expect(getByText('暂无')).toBeTruthy()
    expect(getByText('ws-empty-task-check')).toBeTruthy()

    rerender(
      <TowerMemberDetails
        member={{
          ...member,
          task: 'Active build',
          workspace: 'ws-empty-task-check',
          sessions: []
        }}
        members={view.members}
        commanderBoard={null}
        liveEvents={[]}
        memberNameById={nameMap}
        sessionClosedNotice={false}
        notice={null}
        onOpenSession={() => {}}
        onOpenHome={() => {}}
        onSelectMember={() => {}}
      />
    )
    expect(getByText('Active build')).toBeTruthy()
    expect(queryByText('暂无')).toBeNull()
  })

  it('uses bots.chats.home for homeChat sessions, keeps non-homeChat title verbatim, and omits origin badge for origin=home', () => {
    const view = sampleTowerView({ regular: 4, language: 'zh' })
    const member = view.members[1]
    const nameMap = new Map(view.members.map((m) => [m.memberId, m.name]))

    const { container } = render(
      <TowerMemberDetails
        member={{
          ...member,
          sessions: [
            {
              id: 'sess-home-chat',
              title: 'Renamed room',
              homeChat: true,
              kind: 'chat',
              origin: 'home',
              status: 'running',
              workspace: 'agent-loft-desktop',
              model: null,
              pendingQuestion: null,
              active: true,
              updatedAt: Date.now()
            },
            {
              id: 'sess-literal-home',
              title: 'Home',
              homeChat: false,
              kind: 'chat',
              origin: 'home',
              status: 'idle',
              workspace: 'agent-loft-desktop',
              model: null,
              pendingQuestion: null,
              active: false,
              updatedAt: Date.now()
            },
            {
              id: 'sess-group',
              title: 'Design sync',
              homeChat: false,
              kind: 'chat',
              origin: 'group',
              status: 'running',
              workspace: 'agent-loft-desktop',
              model: null,
              pendingQuestion: null,
              active: true,
              updatedAt: Date.now()
            },
            {
              id: 'sess-worker',
              title: 'Worker run',
              homeChat: false,
              kind: 'terminal',
              origin: 'worker',
              status: 'running',
              workspace: 'agent-loft-desktop',
              model: null,
              pendingQuestion: null,
              active: true,
              updatedAt: Date.now()
            }
          ]
        }}
        members={view.members}
        commanderBoard={null}
        liveEvents={[]}
        memberNameById={nameMap}
        sessionClosedNotice={false}
        notice={null}
        onOpenSession={() => {}}
        onOpenHome={() => {}}
        onSelectMember={() => {}}
      />
    )

    const homeChatRow = container.querySelector<HTMLElement>(
      '[data-tower-session="sess-home-chat"]'
    )
    expect(homeChatRow?.textContent).toContain('主聊天')
    expect(homeChatRow?.textContent).not.toContain('Renamed room')
    expect(homeChatRow?.textContent).not.toContain('主会话')
    expect(homeChatRow?.querySelector('[data-slot="badge"]')).toBeNull()

    const literalHomeRow = container.querySelector<HTMLElement>(
      '[data-tower-session="sess-literal-home"]'
    )
    expect(literalHomeRow?.textContent).toContain('Home')
    expect(literalHomeRow?.textContent).not.toContain('主聊天')
    expect(literalHomeRow?.textContent).not.toContain('主会话')
    expect(literalHomeRow?.querySelector('[data-slot="badge"]')).toBeNull()

    const groupRow = container.querySelector<HTMLElement>('[data-tower-session="sess-group"]')
    expect(groupRow?.textContent).toContain('Design sync')
    expect(groupRow?.textContent).toContain('群聊')

    const workerRow = container.querySelector<HTMLElement>('[data-tower-session="sess-worker"]')
    expect(workerRow?.textContent).toContain('Worker run')
    expect(workerRow?.textContent).toContain('工作者')
  })
})

describe('useTowerViewportSizing live devicePixelRatio matchMedia listener', () => {
  it('updates pixelScale immediately on DPR 1 -> 2 -> 1 without resize events and cleans up listeners', () => {
    let currentDpr = 1
    Object.defineProperty(window, 'devicePixelRatio', {
      configurable: true,
      get: () => currentDpr
    })

    const mediaListeners = new Map<string, Set<EventListenerOrEventListenerObject>>()
    const removeCounts = new Map<string, number>()

    const fireListeners = (query: string): void => {
      const ev = new Event('change')
      const listeners = mediaListeners.get(query)
      if (!listeners) {
        return
      }
      for (const listener of Array.from(listeners)) {
        if (typeof listener === 'function') {
          listener(ev)
        } else {
          listener.handleEvent(ev)
        }
      }
    }

    const matchMediaSpy = vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => {
      const listeners = mediaListeners.get(query) ?? new Set<EventListenerOrEventListenerObject>()
      mediaListeners.set(query, listeners)
      const list = {
        matches: true,
        media: query,
        onchange: null,
        addEventListener: (_event: string, cb: EventListenerOrEventListenerObject) => {
          listeners.add(cb)
        },
        removeEventListener: (_event: string, cb: EventListenerOrEventListenerObject) => {
          listeners.delete(cb)
          removeCounts.set(query, (removeCounts.get(query) ?? 0) + 1)
        },
        addListener: () => {},
        removeListener: () => {},
        dispatchEvent: () => true
      } satisfies MediaQueryList
      return list
    })

    const observedPixelScales: number[] = []
    const spyScene: TowerSceneModule = {
      ...towerScene,
      pickPixelScale: (_w, dpr) => {
        const scale = Math.max(1, Math.round(2 * dpr))
        observedPixelScales.push(scale)
        return scale
      },
      mountFloor: () => ({
        update: () => {},
        setVisible: () => {},
        playConstruction: () => Promise.resolve(),
        playArrival: () => Promise.resolve(),
        playCue: () => {},
        destroy: () => {}
      }),
      mountRoof: () => ({ update: () => {}, setVisible: () => {}, destroy: () => {} }),
      mountGround: () => ({ update: () => {}, setVisible: () => {}, destroy: () => {} }),
      mountCourierLayer: () => ({
        send: () => Promise.resolve(),
        update: () => {},
        destroy: () => {}
      })
    }

    const view = sampleTowerView({ regular: 4, language: 'en' })
    const { unmount } = render(
      <TooltipProvider>
        <TowerViewport
          floors={view.floors}
          teamCounts={view.counts}
          scene={spyScene}
          theme="light"
          animate={false}
          selectedMemberId={null}
          onSelectMember={() => {}}
          onSelectEmptySeat={() => {}}
          onSelectCommanderBoard={() => {}}
        />
      </TooltipProvider>
    )

    expect(observedPixelScales.at(-1)).toBe(2)
    expect(mediaListeners.get('(resolution: 1dppx)')?.size).toBe(1)

    // Switch DPR 1 -> 2 without firing any window resize event
    currentDpr = 2
    act(() => {
      fireListeners('(resolution: 1dppx)')
    })
    expect(observedPixelScales.at(-1)).toBe(4)
    expect(removeCounts.get('(resolution: 1dppx)')).toBe(1)
    expect(mediaListeners.get('(resolution: 2dppx)')?.size).toBe(1)

    // Switch DPR 2 -> 1 without firing any window resize event
    currentDpr = 1
    act(() => {
      fireListeners('(resolution: 2dppx)')
    })
    expect(observedPixelScales.at(-1)).toBe(2)
    expect(removeCounts.get('(resolution: 2dppx)')).toBe(1)
    expect(mediaListeners.get('(resolution: 1dppx)')?.size).toBe(1)

    // Unmount cleans up the active listener cleanly
    unmount()
    expect(mediaListeners.get('(resolution: 1dppx)')?.size).toBe(0)
    expect(matchMediaSpy).toHaveBeenCalled()
  })
})

describe('TowerShell active locate settlement on Pause and prefers-reduced-motion', () => {
  it('aligns Search Enter active locate when prefers-reduced-motion or Pause triggers mid-expansion', () => {
    vi.useFakeTimers()
    window.localStorage.clear()
    resetTowerPreferencesCacheForTests()

    let reducedMotion = false
    const reducedListeners = new Set<EventListenerOrEventListenerObject>()
    vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => {
      const isReduced = query === '(prefers-reduced-motion: reduce)'
      return {
        get matches() {
          return isReduced ? reducedMotion : true
        },
        media: query,
        onchange: null,
        addEventListener: (_event: string, cb: EventListenerOrEventListenerObject) => {
          if (isReduced) {
            reducedListeners.add(cb)
          }
        },
        removeEventListener: (_event: string, cb: EventListenerOrEventListenerObject) => {
          if (isReduced) {
            reducedListeners.delete(cb)
          }
        },
        addListener: () => {},
        removeListener: () => {},
        dispatchEvent: () => true
      } satisfies MediaQueryList
    })

    const noopScene: TowerSceneModule = {
      ...towerScene,
      pickPixelScale: () => 2,
      mountFloor: () => ({
        update: () => {},
        setVisible: () => {},
        playConstruction: () => Promise.resolve(),
        playArrival: () => Promise.resolve(),
        playCue: () => {},
        destroy: () => {}
      }),
      mountRoof: () => ({ update: () => {}, setVisible: () => {}, destroy: () => {} }),
      mountGround: () => ({ update: () => {}, setVisible: () => {}, destroy: () => {} }),
      mountCourierLayer: () => ({
        send: () => Promise.resolve(),
        update: () => {},
        destroy: () => {}
      })
    }

    const view10 = sampleTowerView({ regular: 10, language: 'en' })
    const view11 = sampleTowerView({ regular: 11, language: 'en' })
    const floor3Member = view11.members.find((m) => m.floor === 3 && !m.isCommander)!
    const actions = sampleTowerActions()
    const renderShell = (view: typeof view10) => (
      <TooltipProvider>
        <Dialog open onOpenChange={() => {}}>
          <TowerShell
            view={view}
            actions={actions}
            scene={noopScene}
            people={pixelPeople}
            onLeave={() => {}}
          />
        </Dialog>
      </TooltipProvider>
    )

    const { rerender } = render(renderShell(view10))

    // (a) prefers-reduced-motion: reduce mid-expansion after Search Enter active locate
    rerender(renderShell(view11))
    const floor3Reduced = document.querySelector<HTMLElement>('[data-tower-floor="3"]')!
    const heightsReduced: number[] = []
    const spyReduced = vi.spyOn(floor3Reduced, 'scrollIntoView').mockImplementation(() => {
      heightsReduced.push(Number.parseFloat(floor3Reduced.style.height || '0'))
    })

    act(() => {
      vi.advanceTimersByTime(16)
    })
    fireEvent.click(document.querySelector<HTMLButtonElement>('[data-tower-search-trigger]')!)
    const input1 = screen.getByRole('textbox')
    fireEvent.change(input1, { target: { value: floor3Member.employeeNo } })
    fireEvent.keyDown(input1, { key: 'Enter' })

    act(() => {
      vi.advanceTimersByTime(160)
    })
    const reducedCallsBefore = spyReduced.mock.calls.length
    expect(reducedCallsBefore).toBeGreaterThanOrEqual(1)
    expect(heightsReduced.every((h) => h < 320)).toBe(true)

    act(() => {
      reducedMotion = true
      const ev = new Event('change')
      for (const listener of Array.from(reducedListeners)) {
        if (typeof listener === 'function') {
          listener(ev)
        } else {
          listener.handleEvent(ev)
        }
      }
    })
    expect(Number.parseFloat(floor3Reduced.style.height || '0')).toBe(320)
    expect(spyReduced).toHaveBeenCalledTimes(reducedCallsBefore + 1)
    expect(heightsReduced.at(-1)).toBe(320)

    // (b) Topbar Pause button click mid-expansion after Search Enter active locate
    spyReduced.mockRestore()
    act(() => {
      reducedMotion = false
      const ev = new Event('change')
      for (const listener of Array.from(reducedListeners)) {
        if (typeof listener === 'function') {
          listener(ev)
        } else {
          listener.handleEvent(ev)
        }
      }
    })
    rerender(renderShell(view10))
    act(() => {
      vi.advanceTimersByTime(320)
    })
    rerender(renderShell(view11))
    const floor3Pause = document.querySelector<HTMLElement>('[data-tower-floor="3"]')!
    const heightsPause: number[] = []
    const spyPause = vi.spyOn(floor3Pause, 'scrollIntoView').mockImplementation(() => {
      heightsPause.push(Number.parseFloat(floor3Pause.style.height || '0'))
    })

    act(() => {
      vi.advanceTimersByTime(16)
    })
    fireEvent.click(document.querySelector<HTMLButtonElement>('[data-tower-search-trigger]')!)
    const input2 = screen.getByRole('textbox')
    fireEvent.change(input2, { target: { value: floor3Member.employeeNo } })
    fireEvent.keyDown(input2, { key: 'Enter' })

    act(() => {
      vi.advanceTimersByTime(160)
    })
    const pauseCallsBefore = spyPause.mock.calls.length
    expect(pauseCallsBefore).toBeGreaterThanOrEqual(1)
    expect(heightsPause.every((h) => h < 320)).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: 'Pause animation' }))
    expect(Number.parseFloat(floor3Pause.style.height || '0')).toBe(320)
    expect(spyPause).toHaveBeenCalledTimes(pauseCallsBefore + 1)
    expect(heightsPause.at(-1)).toBe(320)

    // (c) Hidden window (document.visibilityState -> 'hidden') mid-expansion after Search Enter active locate
    spyPause.mockRestore()
    fireEvent.click(screen.getByRole('button', { name: 'Resume animation' }))
    rerender(renderShell(view10))
    act(() => {
      vi.advanceTimersByTime(320)
    })
    rerender(renderShell(view11))
    const floor3Hidden = document.querySelector<HTMLElement>('[data-tower-floor="3"]')!
    const heightsHidden: number[] = []
    const spyHidden = vi.spyOn(floor3Hidden, 'scrollIntoView').mockImplementation(() => {
      heightsHidden.push(Number.parseFloat(floor3Hidden.style.height || '0'))
    })

    act(() => {
      vi.advanceTimersByTime(16)
    })
    fireEvent.click(document.querySelector<HTMLButtonElement>('[data-tower-search-trigger]')!)
    const input3 = screen.getByRole('textbox')
    fireEvent.change(input3, { target: { value: floor3Member.employeeNo } })
    fireEvent.keyDown(input3, { key: 'Enter' })

    act(() => {
      vi.advanceTimersByTime(160)
    })
    const hiddenCallsBefore = spyHidden.mock.calls.length
    expect(hiddenCallsBefore).toBeGreaterThanOrEqual(1)
    expect(heightsHidden.every((h) => h < 320)).toBe(true)

    act(() => {
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        get: () => 'hidden'
      })
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(Number.parseFloat(floor3Hidden.style.height || '0')).toBe(320)
    expect(spyHidden).toHaveBeenCalledTimes(hiddenCallsBefore + 1)
    expect(heightsHidden.at(-1)).toBe(320)

    // Restore visibilityState for subsequent tests
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible'
    })
    document.dispatchEvent(new Event('visibilitychange'))
  })
})

describe('Single-source devicePixelRatio invariants across scene and ui', () => {
  it('updates DPR and pixelScale via device-pixel-content-box ResizeObserver, resize, hidden->visible, and post-render fallback without misalignment', () => {
    let currentDpr = 1
    Object.defineProperty(window, 'devicePixelRatio', {
      configurable: true,
      get: () => currentDpr
    })
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => 'visible'
    })

    const origResizeObserver = globalThis.ResizeObserver
    const dpcbCallbacks: ResizeObserverCallback[] = []
    class MockResizeObserver {
      private readonly cb: ResizeObserverCallback
      constructor(cb: ResizeObserverCallback) {
        this.cb = cb
      }
      observe(_target: Element, options?: ResizeObserverOptions): void {
        if (options?.box === 'device-pixel-content-box') {
          dpcbCallbacks.push(this.cb)
        }
      }
      unobserve(): void {}
      disconnect(): void {}
    }
    globalThis.ResizeObserver = MockResizeObserver

    try {
      const floorOptions: SceneOptions[] = []
      const courierOptions: SceneOptions[] = []
      const spyScene: TowerSceneModule = {
        ...towerScene,
        pickPixelScale: (_w, dpr) => Math.max(1, Math.round(2 * dpr)),
        mountFloor: (_canvas, _scene, opts) => {
          floorOptions.push(opts)
          return {
            update: (_nextScene, nextOpts) => {
              floorOptions.push(nextOpts)
            },
            setVisible: () => {},
            playConstruction: () => Promise.resolve(),
            playArrival: () => Promise.resolve(),
            playCue: () => {},
            destroy: () => {}
          }
        },
        mountRoof: () => ({ update: () => {}, setVisible: () => {}, destroy: () => {} }),
        mountGround: () => ({ update: () => {}, setVisible: () => {}, destroy: () => {} }),
        mountCourierLayer: (_host, opts) => {
          courierOptions.push(opts)
          return {
            send: () => Promise.resolve(),
            update: (nextOpts) => {
              courierOptions.push(nextOpts)
            },
            destroy: () => {}
          }
        }
      }

      const view = sampleTowerView({ regular: 4, language: 'en' })
      const { rerender } = render(
        <TooltipProvider>
          <TowerViewport
            floors={view.floors}
            teamCounts={view.counts}
            scene={spyScene}
            theme="light"
            animate={false}
            selectedMemberId={null}
            onSelectMember={() => {}}
            onSelectEmptySeat={() => {}}
            onSelectCommanderBoard={() => {}}
          />
        </TooltipProvider>
      )

      expect(dpcbCallbacks.length).toBeGreaterThanOrEqual(1)
      expect(floorOptions.at(-1)).toMatchObject({ pixelScale: 2, devicePixelRatio: 1 })
      expect(courierOptions.at(-1)).toMatchObject({ pixelScale: 2, devicePixelRatio: 1 })

      // 1. Primary trigger: device-pixel-content-box ResizeObserver fires on DPR 1 -> 2 with NO resize/matchMedia
      currentDpr = 2
      act(() => {
        for (const cb of dpcbCallbacks) {
          cb([], new MockResizeObserver(cb))
        }
      })
      expect(floorOptions.at(-1)).toMatchObject({ pixelScale: 4, devicePixelRatio: 2 })
      expect(courierOptions.at(-1)).toMatchObject({ pixelScale: 4, devicePixelRatio: 2 })

      // 2. Hidden -> visible transition updates DPR 2 -> 1.5 without resize/matchMedia
      act(() => {
        Object.defineProperty(document, 'visibilityState', {
          configurable: true,
          get: () => 'hidden'
        })
        document.dispatchEvent(new Event('visibilitychange'))
      })
      currentDpr = 1.5
      act(() => {
        Object.defineProperty(document, 'visibilityState', {
          configurable: true,
          get: () => 'visible'
        })
        document.dispatchEvent(new Event('visibilitychange'))
      })
      expect(floorOptions.at(-1)).toMatchObject({ pixelScale: 3, devicePixelRatio: 1.5 })
      expect(courierOptions.at(-1)).toMatchObject({ pixelScale: 3, devicePixelRatio: 1.5 })

      // 3. Silent DPR flip (1.5 -> 2, NO event) + normal rerender: every emitted options pair stays self-consistent
      // (pixelScale === 2 * devicePixelRatio on every update), and post-render fallback converges to (4, 2)
      floorOptions.length = 0
      currentDpr = 2
      rerender(
        <TooltipProvider>
          <TowerViewport
            floors={view.floors}
            teamCounts={{ ...view.counts, working: view.counts.working + 1 }}
            scene={spyScene}
            theme="light"
            animate={false}
            selectedMemberId={null}
            onSelectMember={() => {}}
            onSelectEmptySeat={() => {}}
            onSelectCommanderBoard={() => {}}
          />
        </TooltipProvider>
      )
      for (const opts of floorOptions) {
        expect(opts.pixelScale).toBe(Math.round(2 * opts.devicePixelRatio))
      }
      expect(floorOptions.at(-1)).toMatchObject({ pixelScale: 4, devicePixelRatio: 2 })
      expect(courierOptions.at(-1)).toMatchObject({ pixelScale: 4, devicePixelRatio: 2 })

      // 4. Window resize updates DPR 2 -> 1
      currentDpr = 1
      act(() => {
        window.dispatchEvent(new Event('resize'))
      })
      expect(floorOptions.at(-1)).toMatchObject({ pixelScale: 2, devicePixelRatio: 1 })
      expect(courierOptions.at(-1)).toMatchObject({ pixelScale: 2, devicePixelRatio: 1 })
    } finally {
      globalThis.ResizeObserver = origResizeObserver
    }
  })

  it('restricts window.devicePixelRatio reads in loft/scene and loft/ui exclusively to use-tower-dpr.ts', () => {
    const loftDir = path.resolve(import.meta.dirname, '..')
    const roots = [path.join(loftDir, 'scene'), path.join(loftDir, 'ui')]
    const matches: string[] = []

    const walk = (dir: string): void => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name)
        if (entry.isDirectory()) {
          walk(full)
        } else if (
          /\.(ts|tsx)$/.test(entry.name) &&
          !entry.name.includes('.test.') &&
          readFileSync(full, 'utf8').includes('window.devicePixelRatio')
        ) {
          matches.push(path.relative(loftDir, full).replaceAll('\\', '/'))
        }
      }
    }

    for (const root of roots) {
      walk(root)
    }

    expect(matches).toEqual(['ui/use-tower-dpr.ts'])
  })
})
