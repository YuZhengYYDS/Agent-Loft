import { useState } from 'react'
import { Dialog } from '@/components/ui/dialog'
import { PortalContainerContext } from '@/components/ui/portal-container-context'
import { defineFixture } from '@/component-fixtures/component-fixture'
import { setRendererUiLanguage } from '@/i18n/i18n'
import { pixelPeople } from '@/lib/pixel-people/pixel-people'
import { getDefaultSettings } from '../../../../../shared/loft-profiles/constants'
import type { TowerCollabEvent } from '../../../../../shared/tower/tower-collab-contract'
import { towerScene } from '../scene/tower-scene'
import {
  SAMPLE_TOWER_MEMBER_IDS,
  sampleTowerActions,
  sampleTowerView,
  type TowerSampleOptions
} from '../tower-sample-view'
import type { TowerView } from '../tower-view-contract'
import { TowerShell } from './TowerShell'

const fixtureActions = sampleTowerActions()

function M3FixtureStage({
  width,
  height,
  view,
  initialSelection
}: {
  width: number
  height: number
  view: TowerView
  initialSelection: string | null
}): React.JSX.Element {
  const [host, setHost] = useState<HTMLDivElement | null>(null)
  return (
    <div
      ref={setHost}
      style={{
        width,
        height,
        position: 'relative',
        overflow: 'hidden',
        transform: 'translateZ(0)'
      }}
      className="bg-background"
    >
      {host && (
        <PortalContainerContext.Provider value={host}>
          <Dialog open onOpenChange={() => {}}>
            <TowerShell
              view={view}
              actions={fixtureActions}
              scene={towerScene}
              people={pixelPeople}
              onLeave={() => {}}
              initialSelection={initialSelection}
            />
          </Dialog>
        </PortalContainerContext.Provider>
      )}
    </div>
  )
}

function makeM3Fixture({
  width = 1240,
  height = 840,
  uiLanguage = 'zh',
  buildView,
  initialSelection = SAMPLE_TOWER_MEMBER_IDS.commander,
  afterReady
}: {
  width?: number
  height?: number
  uiLanguage?: 'zh' | 'en'
  buildView: () => TowerView
  initialSelection?: string | null
  afterReady?: (frame: HTMLElement) => void | Promise<void>
}) {
  const defaultSettings = getDefaultSettings('/home/fixture')
  return defineFixture({
    width,
    store: { settings: { ...defaultSettings, uiLanguage } },
    interact: async (frame) => {
      await setRendererUiLanguage(uiLanguage)
      if (afterReady) {
        await afterReady(frame)
      }
    },
    render: () => (
      <M3FixtureStage
        width={width}
        height={height}
        view={buildView()}
        initialSelection={initialSelection}
      />
    )
  })
}

function sampleWithDuplicates(options: TowerSampleOptions): TowerView {
  const base = sampleTowerView(options)
  const dupMember = {
    ...base.members[1],
    memberId: 'sample-dup-helium',
    employeeNo: 'AL-0042',
    hostLabel: 'mac-mini-lab',
    floor: 1,
    seat: 1 as const
  }
  const floors = base.floors.map((floor) =>
    floor.kind === 'regular' && floor.floor === 1
      ? {
          ...floor,
          seats: floor.seats.map((seat, idx) => (idx === 1 ? dupMember : seat))
        }
      : floor
  )
  return {
    ...base,
    floors,
    members: [...base.members, dupMember],
    counts: { ...base.counts, members: base.counts.members + 1, working: base.counts.working + 1 }
  }
}

function sampleWithBoardEvents(): TowerView {
  const base = sampleTowerView({
    regular: 4,
    language: 'zh',
    statuses: { [SAMPLE_TOWER_MEMBER_IDS.helium]: 'waiting' }
  })
  const now = Date.UTC(2026, 11, 22, 8, 58, 0)
  const sampleEvents: TowerCollabEvent[] = [
    {
      id: 'evt-sample-1',
      kind: 'dispatch',
      at: now,
      fromMemberId: SAMPLE_TOWER_MEMBER_IDS.commander,
      toMemberId: SAMPLE_TOWER_MEMBER_IDS.helium,
      title: '绘制 1F 办公室像素场景',
      evidence: 'orchestration-message'
    },
    {
      id: 'evt-sample-2',
      kind: 'result',
      at: now - 120_000,
      fromMemberId: SAMPLE_TOWER_MEMBER_IDS.opus,
      toMemberId: SAMPLE_TOWER_MEMBER_IDS.commander,
      title: '提交楼层分配与持久化模块',
      evidence: 'worker-state'
    }
  ]
  const floors = base.floors.map((floor) =>
    floor.kind === 'commander' && floor.board
      ? { ...floor, board: { ...floor.board, events: sampleEvents } }
      : floor
  )
  return { ...base, floors }
}

/** 1. Add Member dialog open targeting an empty desk (existing bots + sessions + create new). */
export const addMemberModal = makeM3Fixture({
  buildView: () => sampleTowerView({ regular: 4, language: 'zh' }),
  afterReady: async (frame) => {
    const emptySeat = frame.querySelector<HTMLButtonElement>('[data-tower-seat="1-1"]')
    emptySeat?.click()
    await new Promise((r) => setTimeout(r, 80))
  }
})

/** 2. Search popover open with duplicate-name disambiguation (ID + location + host). */
export const searchDisambiguation = makeM3Fixture({
  buildView: () => sampleWithDuplicates({ regular: 4, language: 'zh' }),
  afterReady: async (frame) => {
    const searchBtn = frame.querySelector<HTMLButtonElement>('button[aria-label="搜索成员"]')
    searchBtn?.click()
    await new Promise((r) => setTimeout(r, 60))
    const input = frame.querySelector<HTMLInputElement>('input[aria-label="搜索成员"]')
    if (input) {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
      setter?.call(input, 'Helium')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    }
    await new Promise((r) => setTimeout(r, 80))
  }
})

/** 3. Vacant commander floor with "Assign commander" prompt and candidate list. */
export const vacantCommander = makeM3Fixture({
  buildView: () => sampleTowerView({ regular: 4, commander: false, language: 'zh' }),
  initialSelection: null
})

/** 4. Populated Commander Board scrolled into view with working/needs-input/dispatches/events. */
export const commanderBoardPopulated = makeM3Fixture({
  buildView: sampleWithBoardEvents,
  initialSelection: SAMPLE_TOWER_MEMBER_IDS.commander,
  afterReady: async (frame) => {
    const board = frame.querySelector<HTMLElement>('[data-tower-commander-board]')
    board?.scrollIntoView({ block: 'start', behavior: 'auto' })
    await new Promise((r) => setTimeout(r, 60))
  }
})

/** 5. Waiting member badge showcasing PR #83 waitingOn and worker session origin badge. */
export const waitingMemberBadge = makeM3Fixture({
  buildView: () =>
    sampleTowerView({
      regular: 4,
      language: 'zh',
      statuses: { [SAMPLE_TOWER_MEMBER_IDS.helium]: 'waiting' }
    }),
  initialSelection: SAMPLE_TOWER_MEMBER_IDS.helium
})

/** 6. 101 regular members (22 floors: 22F commander + 21F..1F) verifying virtualized tower. */
export const scale101Members = makeM3Fixture({
  buildView: () => sampleTowerView({ regular: 101, commander: true, language: 'zh' }),
  initialSelection: SAMPLE_TOWER_MEMBER_IDS.commander
})

/** 7. Badge action menu -> Remove from office confirmation dialog open. */
export const badgeRemoveConfirm = makeM3Fixture({
  buildView: () => sampleTowerView({ regular: 4, language: 'zh' }),
  initialSelection: SAMPLE_TOWER_MEMBER_IDS.helium,
  afterReady: async (frame) => {
    const trigger = frame.querySelector<HTMLButtonElement>('[data-tower-badge-menu-trigger]')
    if (trigger) {
      trigger.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
      trigger.click()
    }
    await new Promise((r) => setTimeout(r, 80))
    const items = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')]
    const removeItem = items.find((el) => el.textContent?.includes('移出'))
    removeItem?.click()
    await new Promise((r) => setTimeout(r, 80))
  }
})

/** 8. 420x900 narrow window with astra6.3 selected (2-row topbar + Avatar/Name/Role/Status above fold). */
export const narrow420 = makeM3Fixture({
  width: 420,
  height: 900,
  uiLanguage: 'zh',
  buildView: () => sampleTowerView({ regular: 4, language: 'zh' }),
  initialSelection: SAMPLE_TOWER_MEMBER_IDS.astra
})

/** 9. 568x900 narrow window with astra6.3 selected. */
export const narrow568 = makeM3Fixture({
  width: 568,
  height: 900,
  uiLanguage: 'zh',
  buildView: () => sampleTowerView({ regular: 4, language: 'zh' }),
  initialSelection: SAMPLE_TOWER_MEMBER_IDS.astra
})

/** 10. Unsupported client error state (topbar & close remain usable). */
export const errorUnsupported = makeM3Fixture({
  buildView: () => ({
    ...sampleTowerView({ regular: 4, language: 'zh', error: 'unsupported' }),
    ready: false
  }),
  initialSelection: null
})

/** 11. Unreadable state error with Retry button. */
export const errorUnreadable = makeM3Fixture({
  buildView: () => ({
    ...sampleTowerView({ regular: 4, language: 'zh', error: 'unreadable' }),
    ready: false
  }),
  initialSelection: null
})

/** 12. Bots disabled state in Add Member dialog (Bots & Create New disabled; Sessions usable). */
export const botsDisabled = makeM3Fixture({
  buildView: () => sampleTowerView({ regular: 4, language: 'zh', botsEnabled: false }),
  initialSelection: SAMPLE_TOWER_MEMBER_IDS.commander,
  afterReady: async (frame) => {
    const addBtn = frame.querySelector<HTMLButtonElement>('[data-tower-add-member]')
    addBtn?.click()
    await new Promise((r) => setTimeout(r, 60))
  }
})

/** 13. Office badge Change Avatar modal on a session member (31-character grid, colors, 9 outfits — no upload/generate). */
export const sessionAvatarPicker = makeM3Fixture({
  buildView: () => {
    const base = sampleTowerView({ regular: 4, language: 'zh' })
    const members = base.members.map((m) =>
      m.memberId === SAMPLE_TOWER_MEMBER_IDS.helium
        ? {
            ...m,
            source: {
              kind: 'session' as const,
              hostId: 'local',
              worktreeId: 'wt-session-1',
              agent: 'claude',
              sessionKeys: ['sess-1']
            }
          }
        : m
    )
    const floors = base.floors.map((floor) =>
      floor.kind === 'regular'
        ? {
            ...floor,
            seats: floor.seats.map((seat) =>
              seat?.memberId === SAMPLE_TOWER_MEMBER_IDS.helium
                ? (members.find((m) => m.memberId === seat.memberId) ?? seat)
                : seat
            )
          }
        : floor
    )
    return { ...base, members, floors }
  },
  initialSelection: SAMPLE_TOWER_MEMBER_IDS.helium,
  afterReady: async (frame) => {
    const trigger = frame.querySelector<HTMLButtonElement>('[data-tower-badge-menu-trigger]')
    if (trigger) {
      trigger.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
      trigger.click()
    }
    await new Promise((r) => setTimeout(r, 80))
    const items = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')]
    const avatarItem = items.find((el) => el.textContent?.includes('更换头像'))
    avatarItem?.click()
    await new Promise((r) => setTimeout(r, 120))
  }
})

/** 14. Office badge Change Avatar modal on a Bot/Commander member in headless fixture (safe unavailable fallback). */
export const botAvatarPickerFallback = makeM3Fixture({
  buildView: () => sampleTowerView({ regular: 4, language: 'zh' }),
  initialSelection: SAMPLE_TOWER_MEMBER_IDS.commander,
  afterReady: async (frame) => {
    const trigger = frame.querySelector<HTMLButtonElement>('[data-tower-badge-menu-trigger]')
    if (trigger) {
      trigger.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
      trigger.click()
    }
    await new Promise((r) => setTimeout(r, 80))
    const items = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')]
    const avatarItem = items.find((el) => el.textContent?.includes('更换头像'))
    avatarItem?.click()
    await new Promise((r) => setTimeout(r, 120))
  }
})
