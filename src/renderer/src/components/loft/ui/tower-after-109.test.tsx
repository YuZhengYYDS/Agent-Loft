// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render } from '@testing-library/react'
import { TooltipProvider } from '@/components/ui/tooltip'
import { BOT_CREATED_STATUS_LABEL } from '../../../../../shared/bot-created-kickoff'
import type { TowerSceneModule } from '../scene/tower-scene-contract'
import { towerScene } from '../scene/tower-scene'
import { sampleTowerView } from '../tower-sample-view'
import { TowerMemberDetails } from './TowerMemberDetails'
import { TowerViewport } from './TowerViewport'

vi.mock('@/i18n/use-translate', () => ({
  useTranslate: () => (key: string, fallback?: string) =>
    key === 'tower.details.gettingSetUp' ? '正在准备' : (fallback ?? key),
  useIntlLocale: () => 'zh-CN'
}))

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('TowerMemberDetails BOT_CREATED_STATUS_LABEL localization', () => {
  it('localizes BOT_CREATED_STATUS_LABEL while leaving custom task strings unchanged', () => {
    const view = sampleTowerView({ regular: 4, language: 'zh' })
    const member = view.members[1]
    const nameMap = new Map(view.members.map((m) => [m.memberId, m.name]))

    const { rerender, getByText } = render(
      <TowerMemberDetails
        member={{ ...member, task: BOT_CREATED_STATUS_LABEL }}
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
    expect(getByText('正在准备')).toBeTruthy()

    rerender(
      <TowerMemberDetails
        member={{ ...member, task: 'Implement DPR listener' }}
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
