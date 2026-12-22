// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Toaster, toast } from 'sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { pixelPeople } from '@/lib/pixel-people/pixel-people'
import { SAMPLE_TOWER_MEMBER_IDS, sampleTowerActions, sampleTowerView } from '../tower-sample-view'
import type { TowerActionResult } from '../tower-view-contract'
import { TowerBadgeActionMenu } from './TowerBadgeActionMenu'

afterEach(async () => {
  act(() => {
    toast.dismiss()
  })
  await new Promise((resolve) => setTimeout(resolve, 250))
  cleanup()
})

async function triggerMoveToFirstEmptyDesk(): Promise<void> {
  const trigger = screen.getByRole('button', { name: 'Member actions' })
  fireEvent.pointerDown(trigger)
  fireEvent.click(trigger)

  const moveSubTrigger = await screen.findByText('Move to empty desk')
  fireEvent.pointerMove(moveSubTrigger)
  fireEvent.click(moveSubTrigger)
  fireEvent.keyDown(moveSubTrigger, { key: 'ArrowRight' })

  const deskItem = await screen.findByText(/^\d+F · Desk \d+$/)
  fireEvent.click(deskItem)
}

function liveErrorToasts(): HTMLElement[] {
  return Array.from(
    document.querySelectorAll<HTMLElement>(
      '[data-sonner-toast][data-type="error"]:not([data-removed="true"])'
    )
  )
}

describe('TowerBadgeActionMenu move-seat failure visibility', () => {
  it('shows localized seatTaken error toast once with zero sr-only alert duplicate', async () => {
    const view = sampleTowerView({ regular: 4, language: 'en' })
    const helium = view.members.find((m) => m.memberId === SAMPLE_TOWER_MEMBER_IDS.helium)!
    const moveSeat = vi
      .fn<() => Promise<TowerActionResult>>()
      .mockResolvedValue({ ok: false, reason: 'seat-taken', message: null })

    render(
      <TooltipProvider>
        <Toaster closeButton />
        <TowerBadgeActionMenu
          member={helium}
          floors={view.floors}
          people={pixelPeople}
          actions={{ ...sampleTowerActions(), moveSeat }}
        />
      </TooltipProvider>
    )

    await triggerMoveToFirstEmptyDesk()

    const expected = 'That desk was just taken. Choose another desk.'
    await waitFor(() => {
      const toasts = liveErrorToasts()
      expect(toasts).toHaveLength(1)
      expect(toasts[0]?.textContent).toContain(expected)
    })

    expect(screen.getAllByText(expected)).toHaveLength(1)
    expect(document.querySelectorAll('[role="alert"]')).toHaveLength(0)
    expect(document.querySelectorAll('.sr-only')).toHaveLength(0)
    expect(document.querySelector('section[aria-live="polite"]')).not.toBeNull()
  })

  it('shows localized gone error toast once and keeps it visible if the member unmounts', async () => {
    const view = sampleTowerView({ regular: 4, language: 'en' })
    const helium = view.members.find((m) => m.memberId === SAMPLE_TOWER_MEMBER_IDS.helium)!
    const moveSeat = vi
      .fn<() => Promise<TowerActionResult>>()
      .mockResolvedValue({ ok: false, reason: 'gone', message: null })

    const { rerender } = render(
      <TooltipProvider>
        <Toaster closeButton />
        <TowerBadgeActionMenu
          member={helium}
          floors={view.floors}
          people={pixelPeople}
          actions={{ ...sampleTowerActions(), moveSeat }}
        />
      </TooltipProvider>
    )

    await triggerMoveToFirstEmptyDesk()

    const expected = 'This item is no longer available.'
    await waitFor(() => {
      const toasts = liveErrorToasts()
      expect(toasts).toHaveLength(1)
      expect(toasts[0]?.textContent).toContain(expected)
    })
    expect(screen.getAllByText(expected)).toHaveLength(1)
    expect(document.querySelectorAll('[role="alert"]')).toHaveLength(0)

    // If the removed member unmounts the badge right after returning gone, the toast stays readable.
    rerender(
      <TooltipProvider>
        <Toaster closeButton />
      </TooltipProvider>
    )
    expect(liveErrorToasts()).toHaveLength(1)
    expect(screen.getAllByText(expected)).toHaveLength(1)
  })

  it('shows localized unavailable error toast once', async () => {
    const view = sampleTowerView({ regular: 4, language: 'en' })
    const helium = view.members.find((m) => m.memberId === SAMPLE_TOWER_MEMBER_IDS.helium)!
    const moveSeat = vi
      .fn<() => Promise<TowerActionResult>>()
      .mockResolvedValue({ ok: false, reason: 'unavailable', message: null })

    render(
      <TooltipProvider>
        <Toaster closeButton />
        <TowerBadgeActionMenu
          member={helium}
          floors={view.floors}
          people={pixelPeople}
          actions={{ ...sampleTowerActions(), moveSeat }}
        />
      </TooltipProvider>
    )

    await triggerMoveToFirstEmptyDesk()

    const expected = 'This action is unavailable right now.'
    await waitFor(() => {
      const toasts = liveErrorToasts()
      expect(toasts).toHaveLength(1)
      expect(toasts[0]?.textContent).toContain(expected)
    })
    expect(screen.getAllByText(expected)).toHaveLength(1)
    expect(document.querySelectorAll('[role="alert"]')).toHaveLength(0)
  })

  it('maps thrown exception to localized failed error toast without exposing raw message', async () => {
    const view = sampleTowerView({ regular: 4, language: 'en' })
    const helium = view.members.find((m) => m.memberId === SAMPLE_TOWER_MEMBER_IDS.helium)!
    const moveSeat = vi
      .fn<() => Promise<TowerActionResult>>()
      .mockRejectedValue(new Error('internal failure'))

    render(
      <TooltipProvider>
        <Toaster closeButton />
        <TowerBadgeActionMenu
          member={helium}
          floors={view.floors}
          people={pixelPeople}
          actions={{ ...sampleTowerActions(), moveSeat }}
        />
      </TooltipProvider>
    )

    await triggerMoveToFirstEmptyDesk()

    const expected = 'Could not complete the request. Please try again.'
    await waitFor(() => {
      const toasts = liveErrorToasts()
      expect(toasts).toHaveLength(1)
      expect(toasts[0]?.textContent).toContain(expected)
    })
    expect(screen.getAllByText(expected)).toHaveLength(1)
    expect(document.body.textContent).not.toContain('internal failure')
    expect(document.querySelectorAll('[role="alert"]')).toHaveLength(0)
  })

  it('shows no toast or alert when moveSeat succeeds', async () => {
    const view = sampleTowerView({ regular: 4, language: 'en' })
    const helium = view.members.find((m) => m.memberId === SAMPLE_TOWER_MEMBER_IDS.helium)!
    const moveSeat = vi
      .fn<() => Promise<TowerActionResult>>()
      .mockResolvedValue({ ok: true, memberId: helium.memberId })

    render(
      <TooltipProvider>
        <Toaster closeButton />
        <TowerBadgeActionMenu
          member={helium}
          floors={view.floors}
          people={pixelPeople}
          actions={{ ...sampleTowerActions(), moveSeat }}
        />
      </TooltipProvider>
    )

    await triggerMoveToFirstEmptyDesk()

    await waitFor(() => {
      expect(moveSeat).toHaveBeenCalledTimes(1)
    })
    expect(document.querySelectorAll('[data-sonner-toast]')).toHaveLength(0)
    expect(document.querySelectorAll('[role="alert"]')).toHaveLength(0)
  })

  it('dismisses stale move error when switching to another member or starting the next action, leaving other 4 menu items intact', async () => {
    const view = sampleTowerView({ regular: 4, language: 'en' })
    const helium = view.members.find((m) => m.memberId === SAMPLE_TOWER_MEMBER_IDS.helium)!
    const neon = view.members.find((m) => m.memberId === SAMPLE_TOWER_MEMBER_IDS.neon)!
    const moveSeat = vi
      .fn<() => Promise<TowerActionResult>>()
      .mockResolvedValue({ ok: false, reason: 'seat-taken', message: null })

    const actions = { ...sampleTowerActions(), moveSeat }
    const { rerender } = render(
      <TooltipProvider>
        <Toaster closeButton />
        <TowerBadgeActionMenu
          member={helium}
          floors={view.floors}
          people={pixelPeople}
          actions={actions}
        />
      </TooltipProvider>
    )

    await triggerMoveToFirstEmptyDesk()
    await waitFor(() => {
      expect(liveErrorToasts()).toHaveLength(1)
    })

    // Switching to another member dismisses the prior member's error toast.
    rerender(
      <TooltipProvider>
        <Toaster closeButton />
        <TowerBadgeActionMenu
          member={neon}
          floors={view.floors}
          people={pixelPeople}
          actions={actions}
        />
      </TooltipProvider>
    )
    await waitFor(() => {
      expect(liveErrorToasts()).toHaveLength(0)
    })

    // Trigger another move-seat failure on Neon, then start another menu action (Set role).
    await triggerMoveToFirstEmptyDesk()
    await waitFor(() => {
      expect(liveErrorToasts()).toHaveLength(1)
    })

    const trigger = screen.getByRole('button', { name: 'Member actions' })
    fireEvent.pointerDown(trigger)
    fireEvent.click(trigger)

    expect(await screen.findByText('Change avatar')).toBeTruthy()
    expect(screen.getByText('Set role')).toBeTruthy()
    expect(screen.getByText('Set as commander')).toBeTruthy()
    expect(screen.getByText('Remove from office')).toBeTruthy()

    fireEvent.click(screen.getByText('Set role'))

    await waitFor(() => {
      expect(liveErrorToasts()).toHaveLength(0)
    })
    expect(await screen.findByRole('dialog')).toBeTruthy()
  })
})
