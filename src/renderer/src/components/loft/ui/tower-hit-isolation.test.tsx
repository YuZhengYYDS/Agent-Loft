// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render } from '@testing-library/react'
import { TooltipProvider } from '@/components/ui/tooltip'
import layoutsData from '@/assets/pixel-tower/scene-layouts.json'
import {
  TOWER_FLOOR_HEIGHT,
  TOWER_FLOOR_WIDTH,
  TOWER_PLATE_ZONE,
  type TowerSceneModule
} from '../scene/tower-scene-contract'
import { towerScene } from '../scene/tower-scene'
import { SAMPLE_TOWER_MEMBER_IDS, sampleTowerView } from '../tower-sample-view'
import { TowerFloorCanvas } from './TowerFloorCanvas'

afterEach(() => {
  cleanup()
})

type Rect = { left: number; top: number; right: number; bottom: number }

const BUBBLE_SIZE_ART_PX = 14

function parsePercent(value: string): number {
  return Number.parseFloat(value.replace('%', '')) / 100
}

function buttonCssRect(button: HTMLButtonElement, floorW: number, floorH: number): Rect {
  const left = parsePercent(button.style.left) * floorW
  const top = parsePercent(button.style.top) * floorH
  const width = parsePercent(button.style.width) * floorW
  const height = parsePercent(button.style.height) * floorH
  return { left, top, right: left + width, bottom: top + height }
}

function plateCssRect(button: HTMLButtonElement, floorW: number, floorH: number): Rect {
  const btn = buttonCssRect(button, floorW, floorH)
  const plate = button.querySelector<HTMLElement>('.tower-plate')!
  const cx = btn.left + parsePercent(plate.style.left) * (btn.right - btn.left)
  const top = btn.top + parsePercent(plate.style.top) * (btn.bottom - btn.top)
  const w = Number.parseFloat(plate.style.maxWidth)
  const h = Number.parseFloat(plate.style.maxHeight)
  return { left: cx - w / 2, top, right: cx + w / 2, bottom: top + h }
}

function containsPoint(rect: Rect, x: number, y: number): boolean {
  return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom
}

const noopScene: TowerSceneModule = {
  ...towerScene,
  mountFloor: () => ({
    update: () => {},
    setVisible: () => {},
    playConstruction: () => Promise.resolve(),
    playArrival: () => Promise.resolve(),
    playCue: () => {},
    destroy: () => {}
  })
}

describe('real towerScene bubble-center hit isolation across 1240, 568, and 420 widths', () => {
  const viewports = [
    { label: '1240px desktop', stageWidth: 820, dpr: 1 },
    { label: '568px narrow', stageWidth: 544, dpr: 1 },
    { label: '420px narrow', stageWidth: 404, dpr: 1 }
  ] as const

  it.each(viewports)(
    'routes every seat ? bubble center exclusively to that exact member at $label',
    ({ stageWidth, dpr }) => {
      const view = sampleTowerView({
        regular: 4,
        language: 'zh',
        statuses: {
          [SAMPLE_TOWER_MEMBER_IDS.helium]: 'needs-input',
          [SAMPLE_TOWER_MEMBER_IDS.opus]: 'needs-input',
          [SAMPLE_TOWER_MEMBER_IDS.neon]: 'needs-input',
          [SAMPLE_TOWER_MEMBER_IDS.astra]: 'needs-input'
        }
      })
      const regularFloor = view.floors[1]
      if (regularFloor.kind !== 'regular') {
        throw new Error('Expected regular floor')
      }

      const pixelScale = towerScene.pickPixelScale(stageWidth, dpr)
      const cssPxPerArtPx = pixelScale / dpr
      const cssWidth = TOWER_FLOOR_WIDTH * cssPxPerArtPx
      const cssHeight = TOWER_FLOOR_HEIGHT * cssPxPerArtPx
      const onSelectMember = vi.fn()

      render(
        <TooltipProvider>
          <TowerFloorCanvas
            floor={regularFloor}
            floorKey={`regular-${regularFloor.floor}`}
            commanderCounts={null}
            scene={noopScene}
            options={{ theme: 'light', pixelScale, devicePixelRatio: 1, animate: false }}
            cssPxPerArtPx={cssPxPerArtPx}
            cssWidth={cssWidth}
            cssHeight={cssHeight}
            selectedMemberId={null}
            highlightedMemberIds={new Set()}
            mounted
            visible
            registerFloorElement={() => {}}
            registerContractingElement={() => {}}
            registerFloorHandle={() => {}}
            registerSeatButton={() => {}}
            onSeatKeyDown={() => {}}
            onSelectMember={onSelectMember}
            onSelectEmptySeat={() => {}}
            onSelectCommanderBoard={() => {}}
          />
        </TooltipProvider>
      )

      const buttons = regularFloor.seats.map((_, idx) =>
        document.querySelector<HTMLButtonElement>(`[data-tower-seat="1-${idx}"]`)!
      )
      const hitRects = buttons.map((btn) => buttonCssRect(btn, cssWidth, cssHeight))
      const plateRects = buttons.map((btn) => plateCssRect(btn, cssWidth, cssHeight))

      for (let i = 0; i < regularFloor.seats.length; i += 1) {
        // Seat buttons do not create stacking contexts, so every .tower-plate (z-20) stays above all hit boxes.
        expect(buttons[i].className).not.toMatch(/\bz-\d+\b/)
        const plate = buttons[i].querySelector<HTMLElement>('.tower-plate')!
        expect(plate.className).toContain('z-20')
        expect(Number.parseFloat(plate.style.maxWidth)).toBeLessThanOrEqual(
          TOWER_PLATE_ZONE.width * cssPxPerArtPx
        )
        expect(Number.parseFloat(plate.style.maxHeight)).toBeLessThanOrEqual(
          TOWER_PLATE_ZONE.height * cssPxPerArtPx
        )
        expect(plate.dataset.compact).toBe('true')

        const drawSpec = layoutsData.regularSeatsDraw[i]
        const bx = (drawSpec.bubbleX + BUBBLE_SIZE_ART_PX / 2) * cssPxPerArtPx
        const by = (drawSpec.bubbleY + BUBBLE_SIZE_ART_PX / 2) * cssPxPerArtPx

        // Bubble center must be inside its own seat hit box and outside every other seat hit box & plate zone
        expect(containsPoint(hitRects[i], bx, by)).toBe(true)
        for (let j = 0; j < regularFloor.seats.length; j += 1) {
          if (j === i) {
            continue
          }
          expect(containsPoint(hitRects[j], bx, by)).toBe(false)
          expect(containsPoint(plateRects[j], bx, by)).toBe(false)
        }

        const member = regularFloor.seats[i]
        if (member) {
          onSelectMember.mockClear()
          fireEvent.click(buttons[i])
          expect(onSelectMember).toHaveBeenCalledWith(member.memberId)
        }
      }
    }
  )
})
