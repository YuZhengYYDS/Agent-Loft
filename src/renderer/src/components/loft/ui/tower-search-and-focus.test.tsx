// @vitest-environment happy-dom
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Dialog } from '@/components/ui/dialog'
import { TooltipProvider } from '@/components/ui/tooltip'
import { pixelPeople } from '@/lib/pixel-people/pixel-people'
import type { TowerSceneModule } from '../scene/tower-scene-contract'
import { towerScene } from '../scene/tower-scene'
import { SAMPLE_TOWER_MEMBER_IDS, sampleTowerActions, sampleTowerView } from '../tower-sample-view'
import type { TowerMemberView, TowerView } from '../tower-view-contract'
import { TowerSearchControl } from './TowerSearchControl'
import { TowerShell } from './TowerShell'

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

function makeDuplicateMembers(count: number): TowerMemberView[] {
  const base = sampleTowerView({ regular: count, language: 'en' })
  return base.members
    .filter((m) => !m.isCommander)
    .slice(0, count)
    .map((m, idx) => ({
      ...m,
      memberId: `dup-${idx + 1}`,
      employeeNo: `AL-${String(idx + 100).padStart(4, '0')}`,
      name: 'Helium'
    }))
}

function SearchHarness({
  members,
  onSelect
}: {
  members: readonly TowerMemberView[]
  onSelect: (id: string) => void
}) {
  const [open, setOpen] = useState(true)
  const [query, setQuery] = useState('Helium')
  return (
    <TooltipProvider>
      <TowerSearchControl
        members={members}
        open={open}
        query={query}
        onOpenChange={setOpen}
        onQueryChange={setQuery}
        onSelectMember={onSelect}
      />
    </TooltipProvider>
  )
}

const noopOpenChange = (): void => {}

function OfficeDialogHarness({
  view,
  onOpenChange = noopOpenChange
}: {
  view: TowerView
  onOpenChange?: (open: boolean) => void
}) {
  return (
    <TooltipProvider>
      <Dialog open onOpenChange={onOpenChange}>
        <TowerShell
          view={view}
          actions={sampleTowerActions()}
          scene={noopScene}
          people={pixelPeople}
          onLeave={() => {}}
          initialSelection={SAMPLE_TOWER_MEMBER_IDS.commander}
        />
      </Dialog>
    </TooltipProvider>
  )
}

describe('TowerSearchControl un-capped duplicate matches', () => {
  it('renders all 12 duplicate matches and reaches the 9th match and wraps via ArrowDown/ArrowUp', () => {
    const members = makeDuplicateMembers(12)
    const onSelect = vi.fn()
    render(<SearchHarness members={members} onSelect={onSelect} />)

    const options = screen.getAllByRole('option')
    expect(options).toHaveLength(12)

    const input = screen.getByLabelText('Search members')
    // Move from index 0 -> index 8 (9th match)
    for (let i = 0; i < 8; i += 1) {
      fireEvent.keyDown(input, { key: 'ArrowDown' })
    }
    expect(options[8].getAttribute('aria-selected')).toBe('true')
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onSelect).toHaveBeenCalledWith('dup-9')
  })

  it('wraps cleanly from first to last option on ArrowUp across 9 duplicate matches', () => {
    const members = makeDuplicateMembers(9)
    const onSelect = vi.fn()
    render(<SearchHarness members={members} onSelect={onSelect} />)

    const options = screen.getAllByRole('option')
    expect(options).toHaveLength(9)

    const input = screen.getByLabelText('Search members')
    fireEvent.keyDown(input, { key: 'ArrowUp' })
    expect(options[8].getAttribute('aria-selected')).toBe('true')
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onSelect).toHaveBeenCalledWith('dup-9')
  })
})

describe('TowerShell immediate open shortcuts and post-modal focus restoration', () => {
  it('handles /, PageDown, and Esc immediately on office open without prior Tab or click', async () => {
    const view = sampleTowerView({ regular: 4, language: 'en' })
    const onOpenChange = vi.fn()
    render(<OfficeDialogHarness view={view} onOpenChange={onOpenChange} />)

    const dialog = document.querySelector<HTMLElement>('[data-office-view]')!
    dialog.focus()
    expect(document.activeElement).toBe(dialog)

    // Immediate '/' opens search right from DialogContent
    fireEvent.keyDown(dialog, { key: '/' })
    const searchInput = await screen.findByRole('textbox', { name: 'Search members' })
    expect(searchInput).toBeTruthy()

    // Esc closes search (not the office dialog)
    fireEvent.keyDown(searchInput, { key: 'Escape' })
    expect(screen.queryByRole('textbox', { name: 'Search members' })).toBeNull()
    expect(onOpenChange).not.toHaveBeenCalled()

    // Immediate PageDown from DialogContent moves focus directly from commander to center seat 1-1
    dialog.focus()
    fireEvent.keyDown(dialog, { key: 'PageDown' })
    const centerRegularSeat = document.querySelector<HTMLButtonElement>('[data-tower-seat="1-1"]')!
    expect(document.activeElement).toBe(centerRegularSeat)
  })

  it('closes the office dialog immediately on Esc right after opening', () => {
    const view = sampleTowerView({ regular: 4, language: 'en' })
    const onOpenChange = vi.fn()
    render(<OfficeDialogHarness view={view} onOpenChange={onOpenChange} />)

    const dialog = document.querySelector<HTMLElement>('[data-office-view]')!
    dialog.focus()
    fireEvent.keyDown(dialog, { key: 'Escape' })
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('restores focus to the opener empty seat after closing Add Member via Esc (and never body)', async () => {
    const view = sampleTowerView({ regular: 4, language: 'en' })
    render(<OfficeDialogHarness view={view} />)

    const emptySeat = document.querySelector<HTMLButtonElement>('[data-tower-seat="1-1"]')!
    emptySeat.focus()
    expect(document.activeElement).toBe(emptySeat)

    fireEvent.click(emptySeat)
    const addDialog = await screen.findByRole('dialog', { name: 'Add member to office' })
    expect(addDialog).toBeTruthy()

    // Close via Cancel / Esc and verify focus returns and STAYS on 1-1 past Radix close animation
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Add member to office' })).toBeNull()
    })

    // Simulate Radix portal unmount dropping focus to body during close transition
    document.body.focus()
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 300))
    })
    expect(document.activeElement).toBe(emptySeat)
    expect(document.activeElement).not.toBe(document.body)
  })

  it('falls back to an existing seat when opener seat disappears via floor contraction while modal is open', async () => {
    const view6 = sampleTowerView({ regular: 6, language: 'en' })
    const view5 = sampleTowerView({ regular: 5, language: 'en' })
    const { rerender } = render(<OfficeDialogHarness view={view6} />)

    // Open Add Member from 2F empty seat 2-1
    const upperEmptySeat = document.querySelector<HTMLButtonElement>('[data-tower-seat="2-1"]')!
    upperEmptySeat.focus()
    fireEvent.click(upperEmptySeat)
    expect(await screen.findByRole('dialog', { name: 'Add member to office' })).toBeTruthy()

    // Contract 6 -> 5 while modal is open so 2F seat 2-1 no longer exists
    rerender(<OfficeDialogHarness view={view5} />)

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Add member to office' })).toBeNull()
    })

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 300))
    })
    const active = document.activeElement
    expect(active).not.toBe(document.body)
    expect(active?.hasAttribute('data-tower-seat')).toBe(true)
  })

  it('restores focus to badge menu trigger after closing Set Role sub-dialog (never body)', async () => {
    const view = sampleTowerView({ regular: 4, language: 'en' })
    render(<OfficeDialogHarness view={view} />)

    const menuTrigger = document.querySelector<HTMLButtonElement>(
      '[data-tower-badge-menu-trigger]'
    )!
    menuTrigger.focus()
    fireEvent.pointerDown(menuTrigger, { button: 0, ctrlKey: false })
    fireEvent.click(menuTrigger)

    const setRoleItem = await screen.findByRole('menuitem', { name: 'Set role' })
    fireEvent.click(setRoleItem)

    expect(await screen.findByRole('dialog', { name: 'Set member role' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Set member role' })).toBeNull()
    })

    document.body.focus()
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 300))
    })
    expect(document.activeElement).toBe(menuTrigger)
    expect(document.activeElement).not.toBe(document.body)
  })

  it('preserves scroll position and focuses search trigger (not commander) when cancelling magnifying-glass search with Esc', async () => {
    const view = sampleTowerView({ regular: 101, language: 'en' })
    render(<OfficeDialogHarness view={view} />)

    // Select a lower-floor member and simulate scrolling down to the bottom
    const stage = document.querySelector<HTMLElement>('.tower-stage')!
    stage.scrollTop = 6250

    const trigger = document.querySelector<HTMLButtonElement>('[data-tower-search-trigger]')!
    trigger.focus()
    fireEvent.click(trigger)

    const searchInput = await screen.findByRole('textbox', { name: 'Search members' })
    fireEvent.change(searchInput, { target: { value: 'ZZZXNO' } })
    expect(screen.getByText('No matching members')).toBeTruthy()

    fireEvent.keyDown(searchInput, { key: 'Escape' })
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 60))
    })

    const remountedTrigger = document.querySelector<HTMLButtonElement>(
      '[data-tower-search-trigger]'
    )!
    expect(document.activeElement).toBe(remountedTrigger)
    expect(document.activeElement?.getAttribute('data-tower-seat')).toBeNull()
    expect(stage.scrollTop).toBe(6250)
  })
})
