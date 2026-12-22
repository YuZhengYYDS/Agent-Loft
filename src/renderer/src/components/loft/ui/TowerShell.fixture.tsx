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

/** 8. Narrow 420x800 English layout: verifies topbar Row 2 fits without clipping and body has zero horizontal overflow. */
export const narrow420En = makeTowerFixture({
  width: 420,
  height: 800,
  uiLanguage: 'en',
  sample: { regular: 4, commander: true, language: 'en' },
  initialSelection: SAMPLE_TOWER_MEMBER_IDS.commander
})

/** 9. Narrow 420x800 Chinese layout: verifies topbar Row 2 fits without clipping and body has zero horizontal overflow. */
export const narrow420Zh = makeTowerFixture({
  width: 420,
  height: 800,
  uiLanguage: 'zh',
  sample: { regular: 4, commander: true, language: 'zh' },
  initialSelection: SAMPLE_TOWER_MEMBER_IDS.commander
})
