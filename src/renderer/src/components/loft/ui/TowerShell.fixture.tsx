import { useState } from 'react'
import { Dialog } from '@/components/ui/dialog'
import { PortalContainerContext } from '@/components/ui/portal-container-context'
import { defineFixture } from '@/component-fixtures/component-fixture'
import { setRendererUiLanguage } from '@/i18n/i18n'
import { pixelPeople } from '@/lib/pixel-people/pixel-people'
import { getDefaultSettings } from '../../../../../shared/loft-profiles/constants'
import { towerScene } from '../scene/tower-scene'
import {
  SAMPLE_TOWER_MEMBER_IDS,
  sampleTowerActions,
  sampleTowerView,
  type TowerSampleOptions
} from '../tower-sample-view'
import { TowerShell } from './TowerShell'

const fixtureActions = sampleTowerActions()

function TowerFixtureCanvas({
  width,
  height,
  options,
  initialSelection
}: {
  width: number
  height: number
  options: TowerSampleOptions
  initialSelection: string | null
}): React.JSX.Element {
  const [host, setHost] = useState<HTMLDivElement | null>(null)
  const view = sampleTowerView(options)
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

function makeTowerFixture({
  width = 1240,
  height = 840,
  uiLanguage = 'zh',
  sample = {},
  initialSelection = SAMPLE_TOWER_MEMBER_IDS.commander
}: {
  width?: number
  height?: number
  uiLanguage?: 'zh' | 'en'
  sample?: TowerSampleOptions
  initialSelection?: string | null
} = {}) {
  const defaultSettings = getDefaultSettings('/home/fixture')
  return defineFixture({
    width,
    store: {
      settings: {
        ...defaultSettings,
        uiLanguage
      }
    },
    interact: async () => {
      await setRendererUiLanguage(uiLanguage)
    },
    render: () => (
      <TowerFixtureCanvas
        width={width}
        height={height}
        options={{ language: uiLanguage, ...sample }}
        initialSelection={initialSelection}
      />
    )
  })
}

/** 1. Reference scene: default 4 regular members (1F) + commander (2F), commander selected. */
export const referenceScene = makeTowerFixture({
  width: 1240,
  height: 840,
  uiLanguage: 'zh',
  sample: { regular: 4, commander: true },
  initialSelection: SAMPLE_TOWER_MEMBER_IDS.commander
})

/** 2. Regular member selected: astra6.3 with pending question, active sessions, recent tasks. */
export const regularSelected = makeTowerFixture({
  width: 1240,
  height: 840,
  uiLanguage: 'zh',
  sample: { regular: 4, commander: true },
  initialSelection: SAMPLE_TOWER_MEMBER_IDS.astra
})

/** 3. Unselected: right panel shows floor-grouped member directory. */
export const unselectedDirectory = makeTowerFixture({
  width: 1240,
  height: 840,
  uiLanguage: 'zh',
  sample: { regular: 4, commander: true },
  initialSelection: null
})

/** 4. Narrow window: responsive vertical stack layout. */
export const narrowWindow = makeTowerFixture({
  width: 560,
  height: 860,
  uiLanguage: 'zh',
  sample: { regular: 4, commander: true },
  initialSelection: SAMPLE_TOWER_MEMBER_IDS.commander
})

/** 5. Dark theme showcase (also covered across all fixtures via --theme both). */
export const darkTheme = makeTowerFixture({
  width: 1240,
  height: 840,
  uiLanguage: 'zh',
  sample: { regular: 4, commander: true },
  initialSelection: SAMPLE_TOWER_MEMBER_IDS.commander
})

/** 6. English locale. */
export const englishLocale = makeTowerFixture({
  width: 1240,
  height: 840,
  uiLanguage: 'en',
  sample: { regular: 4, commander: true, language: 'en' },
  initialSelection: SAMPLE_TOWER_MEMBER_IDS.commander
})

/** 7. Multi-floor (11 regular members = 4 floors: 4F commander + 3F/2F/1F). */
export const multiFloor = makeTowerFixture({
  width: 1240,
  height: 840,
  uiLanguage: 'zh',
  sample: { regular: 11, commander: true },
  initialSelection: SAMPLE_TOWER_MEMBER_IDS.commander
})

/** 8. Narrow 420x800 (dialog width 396) English layout. */
export const narrow420En = makeTowerFixture({
  width: 420,
  height: 800,
  uiLanguage: 'en',
  sample: { regular: 4, commander: true, language: 'en' },
  initialSelection: SAMPLE_TOWER_MEMBER_IDS.commander
})

/** 9. Narrow 420x800 (dialog width 396) Chinese layout. */
export const narrow420Zh = makeTowerFixture({
  width: 420,
  height: 800,
  uiLanguage: 'zh',
  sample: { regular: 4, commander: true, language: 'zh' },
  initialSelection: SAMPLE_TOWER_MEMBER_IDS.commander
})

/** 10. Narrow 347x600 (dialog width 323, 600px @ 173% zoom) English layout. */
export const narrow347En = makeTowerFixture({
  width: 347,
  height: 600,
  uiLanguage: 'en',
  sample: { regular: 4, commander: true, language: 'en' },
  initialSelection: SAMPLE_TOWER_MEMBER_IDS.commander
})

/** 11. Narrow 347x600 (dialog width 323, 600px @ 173% zoom) Chinese layout. */
export const narrow347Zh = makeTowerFixture({
  width: 347,
  height: 600,
  uiLanguage: 'zh',
  sample: { regular: 4, commander: true, language: 'zh' },
  initialSelection: SAMPLE_TOWER_MEMBER_IDS.commander
})

/** 12. Minimum window 600x400 (dialog width 576) English layout. */
export const min600x400En = makeTowerFixture({
  width: 600,
  height: 400,
  uiLanguage: 'en',
  sample: { regular: 4, commander: true, language: 'en' },
  initialSelection: SAMPLE_TOWER_MEMBER_IDS.commander
})

/** 13. Minimum window 600x400 (dialog width 576) Chinese layout. */
export const min600x400Zh = makeTowerFixture({
  width: 600,
  height: 400,
  uiLanguage: 'zh',
  sample: { regular: 4, commander: true, language: 'zh' },
  initialSelection: SAMPLE_TOWER_MEMBER_IDS.commander
})

function ScrollbarGutterFixtureCanvas(): React.JSX.Element {
  const [host, setHost] = useState<HTMLDivElement | null>(null)
  const [extraFloors, setExtraFloors] = useState(false)
  const [tallBadge, setTallBadge] = useState(false)
  const base = sampleTowerView({ regular: extraFloors ? 11 : 4, commander: true, language: 'en' })
  const view = {
    ...base,
    members: base.members.map((m) =>
      m.memberId === SAMPLE_TOWER_MEMBER_IDS.helium
        ? {
            ...m,
            sessions: tallBadge ? m.sessions : [],
            recentTasks: tallBadge
              ? Array.from({ length: 18 }, (_, i) => ({
                  id: `task-${i}`,
                  title: `Recent task ${i + 1} to force side panel scrollbar`,
                  state: 'completed' as const,
                  at: Date.now() - i * 60_000,
                  assigneeMemberId: m.memberId,
                  assigneeLabel: m.name,
                  source: 'bot-item' as const
                }))
              : []
          }
        : m
    )
  }

  return (
    <div
      ref={setHost}
      style={{
        width: 1536,
        height: 1024,
        position: 'relative',
        overflow: 'hidden',
        transform: 'translateZ(0)'
      }}
      className="bg-background"
    >
      <div className="fixed top-0 left-0 z-[999] flex gap-1">
        <button
          type="button"
          data-gutter-toggle-floor=""
          onClick={() => setExtraFloors((prev) => !prev)}
        >
          Toggle Floors
        </button>
        <button
          type="button"
          data-gutter-toggle-badge=""
          onClick={() => setTallBadge((prev) => !prev)}
        >
          Toggle Badge
        </button>
      </div>
      {host && (
        <PortalContainerContext.Provider value={host}>
          <Dialog open onOpenChange={() => {}}>
            <TowerShell
              view={view}
              actions={fixtureActions}
              scene={towerScene}
              people={pixelPeople}
              onLeave={() => {}}
              initialSelection={SAMPLE_TOWER_MEMBER_IDS.helium}
            />
          </Dialog>
        </PortalContainerContext.Provider>
      )}
    </div>
  )
}

/** 14. Scrollbar-gutter invariance harness at 1536x1024 (toggles 2F<->4F and short<->tall badge). */
export const scrollbarGutter1536 = defineFixture({
  width: 1536,
  store: {
    settings: {
      ...getDefaultSettings('/home/fixture'),
      uiLanguage: 'en'
    }
  },
  interact: async () => {
    await setRendererUiLanguage('en')
  },
  render: () => <ScrollbarGutterFixtureCanvas />
})

function ManyCandidates600x400Canvas(): React.JSX.Element {
  const [host, setHost] = useState<HTMLDivElement | null>(null)
  const base = sampleTowerView({ regular: 4, commander: true, language: 'en' })
  const firstBot = base.candidates.find((c) => c.kind === 'bot')
  const firstSession = base.candidates.find((c) => c.kind === 'session')
  const tenBots = firstBot
    ? Array.from({ length: 10 }, (_, idx) => ({
        ...firstBot,
        botId: `bot-many-${idx + 1}`,
        name: `Candidate Bot ${idx + 1}`,
        avatar: { ...firstBot.avatar, id: `bot-many-${idx + 1}`, name: `Candidate Bot ${idx + 1}` }
      }))
    : []
  const tenSessions = firstSession
    ? Array.from({ length: 10 }, (_, idx) => ({
        ...firstSession,
        sessionKey: `sess-many-${idx + 1}`,
        title: `Standalone Session ${idx + 1}`
      }))
    : []
  const view = { ...base, candidates: [...tenBots, ...tenSessions] }

  return (
    <div
      ref={setHost}
      style={{
        width: 600,
        height: 400,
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
              initialSelection={SAMPLE_TOWER_MEMBER_IDS.helium}
            />
          </Dialog>
        </PortalContainerContext.Provider>
      )}
    </div>
  )
}

/** 15. 600x400 harness with 10 bot candidates + 10 session candidates for Item 6 dialog audit. */
export const dialogs600x400 = defineFixture({
  width: 600,
  store: {
    settings: {
      ...getDefaultSettings('/home/fixture'),
      uiLanguage: 'en'
    }
  },
  interact: async () => {
    await setRendererUiLanguage('en')
  },
  render: () => <ManyCandidates600x400Canvas />
})
