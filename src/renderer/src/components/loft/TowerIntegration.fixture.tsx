import { useState } from 'react'
import { Dialog } from '@/components/ui/dialog'
import { PortalContainerContext } from '@/components/ui/portal-container-context'
import { defineFixture } from '@/component-fixtures/component-fixture'
import { setRendererUiLanguage } from '@/i18n/i18n'
import { pixelPeople } from '@/lib/pixel-people/pixel-people'
import { getDefaultSettings } from '../../../../shared/loft-profiles/constants'
import { towerScene } from './scene/tower-scene'
import {
  SAMPLE_TOWER_MEMBER_IDS,
  sampleTowerActions,
  sampleTowerView,
  type TowerSampleOptions
} from './tower-sample-view'
import { TowerShell } from './ui/TowerShell'

const fixtureActions = sampleTowerActions()

function IntegrationCanvas({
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

function makeFixture({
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
  return defineFixture({
    width,
    store: { settings: { ...getDefaultSettings('/home/fixture'), uiLanguage } },
    interact: async () => {
      await setRendererUiLanguage(uiLanguage)
    },
    render: () => (
      <IntegrationCanvas
        width={width}
        height={height}
        options={{ language: uiLanguage, ...sample }}
        initialSelection={initialSelection}
      />
    )
  })
}

export const reference = makeFixture()
export const memberSelected = makeFixture({ initialSelection: SAMPLE_TOWER_MEMBER_IDS.astra })
export const unselected = makeFixture({ initialSelection: null })
export const vacantCommander = makeFixture({ sample: { commander: false }, initialSelection: null })
export const elevenMembers = makeFixture({ sample: { regular: 11 } })
export const english = makeFixture({ uiLanguage: 'en', sample: { language: 'en' } })
export const narrow = makeFixture({ width: 560, height: 860 })
