// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { TooltipProvider } from '@/components/ui/tooltip'
import type { TowerActionResult } from '../tower-view-contract'
import { SAMPLE_TOWER_MEMBER_IDS, sampleTowerActions, sampleTowerView } from '../tower-sample-view'
import { TowerAddMemberDialog } from './TowerAddMemberDialog'
import { TowerBadgeActionMenu } from './TowerBadgeActionMenu'
import { TowerEmployeeBadge } from './TowerEmployeeBadge'
import { TowerMemberDetails } from './TowerMemberDetails'
import { blueprintPeople } from './fixture-support/blueprint-people'

afterEach(() => {
  cleanup()
})

describe('TowerAddMemberDialog states', () => {
  it('locks submissions while in-flight, surfaces failure reason, and allows retry', async () => {
    const view = sampleTowerView({ regular: 4, language: 'en' })
    let resolveFirst: ((value: TowerActionResult) => void) | null = null
    const addBot = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<TowerActionResult>((resolve) => {
            resolveFirst = resolve
          })
      )
      .mockResolvedValueOnce({ ok: true, memberId: 'new-m1' })

    const onAdded = vi.fn()
    const onOpenChange = vi.fn()

    render(
      <TooltipProvider>
        <TowerAddMemberDialog
          open
          targetSeat={{ floor: 1, seat: 1 }}
          candidates={view.candidates}
          members={view.members}
          people={blueprintPeople}
          actions={{ ...sampleTowerActions(), addBot }}
          onOpenChange={onOpenChange}
          onAdded={onAdded}
        />
      </TooltipProvider>
    )

    const addButtons = screen.getAllByRole('button', { name: 'Add' })
    fireEvent.click(addButtons[0])
    // Second rapid click while in-flight must not trigger duplicate submission
    fireEvent.click(addButtons[0])
    expect(addBot).toHaveBeenCalledTimes(1)
    expect(addBot).toHaveBeenCalledWith(
      { hostId: 'local', botId: 'sample-bot-a' },
      { floor: 1, seat: 1 }
    )

    resolveFirst!({ ok: false, reason: 'seat-taken', message: null })
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toContain('desk was just taken')
    })

    // Retry succeeds cleanly
    fireEvent.click(screen.getAllByRole('button', { name: 'Add' })[0])
    await waitFor(() => {
      expect(onAdded).toHaveBeenCalledWith('new-m1')
      expect(onOpenChange).toHaveBeenCalledWith(false)
    })
  })

  it('clears stale session selection when candidate disappears live', async () => {
    const view = sampleTowerView({ regular: 4, language: 'en' })
    const { rerender } = render(
      <TooltipProvider>
        <TowerAddMemberDialog
          open
          targetSeat={null}
          candidates={view.candidates}
          members={view.members}
          people={blueprintPeople}
          actions={sampleTowerActions()}
          onOpenChange={() => {}}
          onAdded={() => {}}
        />
      </TooltipProvider>
    )

    // Radix Tabs activates on pointerDown/click; mouseDown+click ensures switching in happy-dom
    const sessionsTab = screen.getByRole('tab', { name: 'Existing sessions' })
    fireEvent.mouseDown(sessionsTab)
    fireEvent.click(sessionsTab)

    const sessionRow = await screen.findByText('Ad-hoc debugging session')
    fireEvent.click(sessionRow)
    expect(screen.getByLabelText('Name')).toBeTruthy()

    // Candidate disappears from live view.candidates
    rerender(
      <TooltipProvider>
        <TowerAddMemberDialog
          open
          targetSeat={null}
          candidates={view.candidates.filter((c) => c.kind !== 'session')}
          members={view.members}
          people={blueprintPeople}
          actions={sampleTowerActions()}
          onOpenChange={() => {}}
          onAdded={() => {}}
        />
      </TooltipProvider>
    )

    await waitFor(() => {
      expect(screen.getByRole('status').textContent).toContain('already added or closed')
    })
  })
})

describe('PR #83 fields and non-destructive remove copy', () => {
  it('renders waitingOn only when status is waiting and tags session origin', () => {
    const view = sampleTowerView({
      regular: 4,
      language: 'en',
      statuses: { [SAMPLE_TOWER_MEMBER_IDS.helium]: 'waiting' }
    })
    const helium = view.members.find((m) => m.memberId === SAMPLE_TOWER_MEMBER_IDS.helium)!
    const commander = view.members.find((m) => m.memberId === SAMPLE_TOWER_MEMBER_IDS.commander)!

    const { rerender } = render(
      <TooltipProvider>
        <TowerEmployeeBadge
          member={helium}
          floors={view.floors}
          people={blueprintPeople}
          actions={sampleTowerActions()}
        />
      </TooltipProvider>
    )
    expect(screen.getByText('Waiting for the upstream review result')).toBeTruthy()

    // Non-waiting member omits waitingOn
    rerender(
      <TooltipProvider>
        <TowerEmployeeBadge
          member={commander}
          floors={view.floors}
          people={blueprintPeople}
          actions={sampleTowerActions()}
        />
      </TooltipProvider>
    )
    expect(document.querySelector('[data-tower-waiting-on]')).toBeNull()

    // Linked sessions display origin badges (Home / Group / Worker)
    render(
      <TooltipProvider>
        <TowerMemberDetails
          member={commander}
          members={view.members}
          commanderBoard={null}
          liveEvents={[]}
          memberNameById={new Map(view.members.map((m) => [m.memberId, m.name]))}
          sessionClosedNotice={false}
          notice={null}
          onOpenSession={() => {}}
          onOpenHome={() => {}}
          onSelectMember={() => {}}
        />
      </TooltipProvider>
    )
    expect(screen.getByText('Home')).toBeTruthy()
    expect(screen.getByText('Group')).toBeTruthy()
  })

  it('shows explicit non-destructive warning when removing a member from office', async () => {
    const view = sampleTowerView({ regular: 4, language: 'en' })
    const removeFromOffice = vi.fn().mockResolvedValue({ ok: true, memberId: 'sample-r01' })
    const helium = view.members.find((m) => m.memberId === SAMPLE_TOWER_MEMBER_IDS.helium)!

    render(
      <TooltipProvider>
        <TowerBadgeActionMenu
          member={helium}
          floors={view.floors}
          people={blueprintPeople}
          actions={{ ...sampleTowerActions(), removeFromOffice }}
        />
      </TooltipProvider>
    )

    const trigger = screen.getByLabelText('Member actions')
    fireEvent.pointerDown(trigger)
    fireEvent.click(trigger)

    const removeItem = await screen.findByText('Remove from office')
    fireEvent.click(removeItem)

    expect(
      await screen.findByText(/does not delete the bot, workspace, or session history/i)
    ).toBeTruthy()
  })
})
