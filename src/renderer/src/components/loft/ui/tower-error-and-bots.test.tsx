// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Dialog } from '@/components/ui/dialog'
import { TooltipProvider } from '@/components/ui/tooltip'
import { pixelPeople } from '@/lib/pixel-people/pixel-people'
import type { TowerSceneModule } from '../scene/tower-scene-contract'
import { towerScene } from '../scene/tower-scene'
import { sampleTowerActions, sampleTowerView } from '../tower-sample-view'
import type { TowerActions, TowerView } from '../tower-view-contract'
import { TowerAddMemberDialog } from './TowerAddMemberDialog'
import { TowerShell } from './TowerShell'

vi.mock('@/components/bots/NewBotDialog', () => ({
  NewBotDialog: ({ open }: { open: boolean }) =>
    open ? <div data-testid="mock-new-bot-dialog">NewBotDialog mounted</div> : null
}))

afterEach(() => {
  cleanup()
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

function renderShell(
  view: TowerView,
  actions: TowerActions,
  onOpenChange: (open: boolean) => void = () => {}
) {
  return render(
    <TooltipProvider>
      <Dialog open onOpenChange={onOpenChange}>
        <TowerShell
          view={view}
          actions={actions}
          scene={noopScene}
          people={pixelPeople}
          onLeave={() => onOpenChange(false)}
        />
      </Dialog>
    </TooltipProvider>
  )
}

describe('TowerShell error state UI (view.error)', () => {
  it('renders unsupported error instead of loading and keeps topbar & close usable', () => {
    const base = sampleTowerView({ regular: 4, language: 'en' })
    const view: TowerView = { ...base, ready: false, error: 'unsupported' }
    const onOpenChange = vi.fn()

    renderShell(view, sampleTowerActions(), onOpenChange)

    expect(screen.queryByText('Loading Pixel Office…')).toBeNull()
    expect(screen.getByRole('alert').textContent).toContain(
      'Pixel Office is not available in this client'
    )
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull()

    const closeBtn = screen.getByRole('button', { name: 'Close Pixel Office' })
    fireEvent.click(closeBtn)
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('renders unreadable error with Retry button calling actions.retry when retry is provided', () => {
    const base = sampleTowerView({ regular: 4, language: 'en' })
    const view: TowerView = { ...base, ready: false, error: 'unreadable' }
    const retry = vi.fn()
    const onOpenChange = vi.fn()

    renderShell(view, { ...sampleTowerActions(), retry }, onOpenChange)

    expect(screen.queryByText('Loading Pixel Office…')).toBeNull()
    expect(screen.getByRole('alert').textContent).toContain('Could not read office data')

    const retryBtn = screen.getByRole('button', { name: 'Retry' })
    fireEvent.click(retryBtn)
    expect(retry).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByRole('button', { name: 'Close Pixel Office' }))
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('omits the Retry button on unreadable error when actions.retry is undefined', () => {
    const base = sampleTowerView({ regular: 4, language: 'en' })
    const view: TowerView = { ...base, ready: false, error: 'unreadable' }
    const actions: TowerActions = { ...sampleTowerActions(), retry: undefined }

    renderShell(view, actions)

    expect(screen.getByRole('alert').textContent).toContain('Could not read office data')
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull()
  })
})

describe('TowerAddMemberDialog botsEnabled handling and lazy NewBotDialog launch', () => {
  it('shows Bots feature is disabled on Existing bots & Create new tabs while keeping Existing sessions usable', async () => {
    const view = sampleTowerView({ regular: 4, language: 'en' })
    const addSession = vi.fn().mockResolvedValue({ ok: true, memberId: 'new-s1' })

    render(
      <TooltipProvider>
        <TowerAddMemberDialog
          open
          targetSeat={{ floor: 1, seat: 1 }}
          candidates={view.candidates}
          members={view.members}
          botsEnabled={false}
          people={pixelPeople}
          actions={{ ...sampleTowerActions(), addSession }}
          onOpenChange={() => {}}
          onAdded={() => {}}
        />
      </TooltipProvider>
    )

    // Existing bots tab shows disabled message (not empty bot list or Add buttons)
    expect(screen.getByRole('status').textContent).toContain('Bots feature is disabled')
    expect(screen.queryByRole('button', { name: 'Add' })).toBeNull()

    // Create new tab also shows disabled message (not NewBotDialog launch button)
    const createTab = screen.getByRole('tab', { name: 'Create new' })
    fireEvent.mouseDown(createTab)
    fireEvent.click(createTab)
    expect(screen.getByRole('status').textContent).toContain('Bots feature is disabled')
    expect(screen.queryByRole('button', { name: 'Create new agent' })).toBeNull()

    // Existing sessions tab stays fully usable
    const sessionsTab = screen.getByRole('tab', { name: 'Existing sessions' })
    fireEvent.mouseDown(sessionsTab)
    fireEvent.click(sessionsTab)
    fireEvent.click(await screen.findByText('Ad-hoc debugging session'))
    fireEvent.click(screen.getByRole('button', { name: 'Add to office' }))

    await waitFor(() => {
      expect(addSession).toHaveBeenCalledTimes(1)
    })
  })

  it.each([true, undefined])(
    'enables Create new agent and mounts NewBotDialog when botsEnabled=%s even without window.api.bots.create',
    async (botsEnabled) => {
      const view = sampleTowerView({ regular: 4, language: 'en' })
      // Explicitly verify no window.api.bots.create exists in test environment
      expect(
        (window as { api?: { bots?: { create?: unknown } } }).api?.bots?.create
      ).toBeUndefined()

      render(
        <TooltipProvider>
          <TowerAddMemberDialog
            open
            targetSeat={null}
            candidates={view.candidates}
            members={view.members}
            botsEnabled={botsEnabled}
            people={pixelPeople}
            actions={sampleTowerActions()}
            onOpenChange={() => {}}
            onAdded={() => {}}
          />
        </TooltipProvider>
      )

      const createTab = screen.getByRole('tab', { name: 'Create new' })
      fireEvent.mouseDown(createTab)
      fireEvent.click(createTab)

      const createBtn = screen.getByRole('button', { name: 'Create new agent' })
      expect(createBtn.hasAttribute('disabled')).toBe(false)
      fireEvent.click(createBtn)

      expect(await screen.findByTestId('mock-new-bot-dialog')).toBeTruthy()
    }
  )
})
