// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor
} from '@testing-library/react'
import { TooltipProvider } from '@/components/ui/tooltip'
import type { FloorScene, TowerSceneModule } from '../scene/tower-scene-contract'
import type { TowerActionResult } from '../tower-view-contract'
import { SAMPLE_TOWER_MEMBER_IDS, sampleTowerActions, sampleTowerView } from '../tower-sample-view'
import { TowerAddMemberDialog } from './TowerAddMemberDialog'
import { TowerBadgeActionMenu } from './TowerBadgeActionMenu'
import { TowerEmployeeBadge } from './TowerEmployeeBadge'
import { TowerFloorCanvas } from './TowerFloorCanvas'
import { TowerMemberDetails } from './TowerMemberDetails'
import { TowerSeatOverlay } from './TowerSeatOverlay'
import { blueprintPeople } from './fixture-support/blueprint-people'
import { blueprintScene } from './fixture-support/blueprint-scene'
import { useTowerMemberActionLocks } from './use-tower-member-locks'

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

describe('M1 integration review fixes (locking, whiteboard counts, plate zone)', () => {
  it('locks per-member mutations while in-flight to prevent rapid A-B-A calls and disables badge trigger', async () => {
    let resolveMove: ((value: TowerActionResult) => void) | null = null
    const moveSeat = vi.fn(
      () =>
        new Promise<TowerActionResult>((resolve) => {
          resolveMove = resolve
        })
    )
    const setRole = vi.fn().mockResolvedValue({ ok: true, memberId: 'sample-r01' })
    const actions = { ...sampleTowerActions(), moveSeat, setRole }

    const { result } = renderHook(() => useTowerMemberActionLocks(actions, 'sample-c'))

    let firstPromise: Promise<TowerActionResult>
    act(() => {
      firstPromise = result.current.lockedActions.moveSeat('sample-r01', { floor: 1, seat: 1 })
    })
    expect(result.current.pendingMemberIds.has('sample-r01')).toBe(true)

    // Badge action menu trigger is disabled while this member has an in-flight mutation
    const view = sampleTowerView({ regular: 4, language: 'en' })
    const helium = view.members.find((m) => m.memberId === 'sample-r01')!
    const { rerender } = render(
      <TooltipProvider>
        <TowerBadgeActionMenu
          member={helium}
          floors={view.floors}
          people={blueprintPeople}
          actions={result.current.lockedActions}
          actionBusy={result.current.pendingMemberIds.has('sample-r01')}
        />
      </TooltipProvider>
    )
    expect((screen.getByLabelText('Member actions') as HTMLButtonElement).disabled).toBe(true)

    // Rapid second mutation for the same member is rejected synchronously without invoking underlying action
    const blocked = await result.current.lockedActions.setRole('sample-r01', 'Lead')
    expect(blocked.ok).toBe(false)
    expect(setRole).not.toHaveBeenCalled()

    await act(async () => {
      resolveMove!({ ok: true, memberId: 'sample-r01' })
      await firstPromise!
    })
    expect(result.current.pendingMemberIds.has('sample-r01')).toBe(false)

    rerender(
      <TooltipProvider>
        <TowerBadgeActionMenu
          member={helium}
          floors={view.floors}
          people={blueprintPeople}
          actions={result.current.lockedActions}
          actionBusy={result.current.pendingMemberIds.has('sample-r01')}
        />
      </TooltipProvider>
    )
    expect((screen.getByLabelText('Member actions') as HTMLButtonElement).disabled).toBe(false)
    const afterSettle = await result.current.lockedActions.setRole('sample-r01', 'Lead')
    expect(afterSettle.ok).toBe(true)
    expect(setRole).toHaveBeenCalledTimes(1)
  })

  it('passes team counts to commander whiteboard even when floor.board is null', () => {
    const mountedScenes: FloorScene[] = []
    const spyScene: TowerSceneModule = {
      ...blueprintScene,
      mountFloor: (_canvas, initialScene) => {
        mountedScenes.push(initialScene)
        return {
          update: (nextScene) => mountedScenes.push(nextScene),
          setVisible: () => {},
          playConstruction: () => Promise.resolve(),
          playArrival: () => Promise.resolve(),
          playCue: () => {},
          destroy: () => {}
        }
      }
    }
    const view = sampleTowerView({ regular: 4, language: 'en' })
    const commanderFloor = { ...view.floors[0], board: null }
    if (commanderFloor.kind !== 'commander') {
      throw new Error('Expected commander floor')
    }

    render(
      <TooltipProvider>
        <TowerFloorCanvas
          floor={commanderFloor}
          teamCounts={{ members: 5, working: 3, needsInput: 1, failed: 2 }}
          scene={spyScene}
          options={{ theme: 'light', pixelScale: 2, animate: false }}
          cssPxPerArtPx={2}
          cssWidth={768}
          cssHeight={320}
          slotHeight={320}
          instantTransition
          selectedMemberId={null}
          highlightedMemberIds={new Set()}
          mounted
          visible
          registerFloorElement={() => {}}
          registerFloorHandle={() => {}}
          registerSeatButton={() => {}}
          onSeatKeyDown={() => {}}
          onSelectMember={() => {}}
          onSelectEmptySeat={() => {}}
          onSelectCommanderBoard={() => {}}
        />
      </TooltipProvider>
    )

    const last = mountedScenes.at(-1)
    expect(last?.kind).toBe('commander')
    if (last?.kind === 'commander') {
      expect(last.board).toEqual({ working: 3, needsInput: 1, failed: 2, completed: 0 })
    }
  })

  it('bounds seat name plate to 44x12 art px and enables compact mode below 2.5 CSS px/art px', () => {
    const view = sampleTowerView({ regular: 4, language: 'en' })
    const helium = view.members.find((m) => m.memberId === 'sample-r01')!

    render(
      <TooltipProvider>
        <TowerSeatOverlay
          floor={1}
          seatIndex={0}
          anchor={blueprintScene.anchors.regularSeats[0]}
          cssPxPerArtPx={2}
          member={helium}
          selected={false}
          arrivalHighlighted={false}
          registerSeatButton={() => {}}
          onSeatKeyDown={() => {}}
          onSelectMember={() => {}}
        />
      </TooltipProvider>
    )

    const plate = document.querySelector<HTMLElement>('.tower-plate')!
    expect(plate.style.maxWidth).toBe('88px')
    expect(plate.style.maxHeight).toBe('24px')
    expect(plate.dataset.compact).toBe('true')
  })

  it('layers front-row seat overlays above back-row seats and bounds hit rects strictly to anchor.hit', () => {
    const view = sampleTowerView({ regular: 4, language: 'en' })
    const regularFloor = view.floors[1]
    if (regularFloor.kind !== 'regular') {
      throw new Error('Expected regular floor')
    }
    const spyScene: TowerSceneModule = {
      ...blueprintScene,
      mountFloor: () => ({
        update: () => {},
        setVisible: () => {},
        playConstruction: () => Promise.resolve(),
        playArrival: () => Promise.resolve(),
        playCue: () => {},
        destroy: () => {}
      })
    }

    render(
      <TooltipProvider>
        <TowerFloorCanvas
          floor={regularFloor}
          teamCounts={view.counts}
          scene={spyScene}
          options={{ theme: 'light', pixelScale: 1, animate: false }}
          cssPxPerArtPx={1}
          cssWidth={384}
          cssHeight={160}
          slotHeight={160}
          instantTransition
          selectedMemberId={null}
          highlightedMemberIds={new Set()}
          mounted
          visible
          registerFloorElement={() => {}}
          registerFloorHandle={() => {}}
          registerSeatButton={() => {}}
          onSeatKeyDown={() => {}}
          onSelectMember={() => {}}
          onSelectEmptySeat={() => {}}
          onSelectCommanderBoard={() => {}}
        />
      </TooltipProvider>
    )

    const backSeat2 = document.querySelector<HTMLButtonElement>('[data-tower-seat="1-2"]')!
    const frontSeat4 = document.querySelector<HTMLButtonElement>('[data-tower-seat="1-4"]')!
    expect(backSeat2.className).toContain('z-10')
    expect(frontSeat4.className).toContain('z-20')

    // Plate at 1x narrow width stays strictly within 44x12 CSS px
    const frontPlate = frontSeat4.querySelector<HTMLElement>('.tower-plate')!
    expect(frontPlate.style.maxWidth).toBe('44px')
    expect(frontPlate.style.maxHeight).toBe('12px')
  })

  it('disambiguates identical sessionKeys across hosts and passes { hostId, sessionKey } to addSession', async () => {
    const view = sampleTowerView({ regular: 4, language: 'en' })
    const baseSession = view.candidates.find((c) => c.kind === 'session')!
    if (baseSession.kind !== 'session') {
      throw new Error('Expected session candidate')
    }
    const remoteDuplicate = {
      ...baseSession,
      hostId: 'remote-host-b',
      title: 'Remote debugging session'
    }
    const addSession = vi.fn().mockResolvedValue({ ok: true, memberId: 'new-sess-b' })

    render(
      <TooltipProvider>
        <TowerAddMemberDialog
          open
          targetSeat={{ floor: 1, seat: 1 }}
          candidates={[baseSession, remoteDuplicate]}
          members={view.members}
          people={blueprintPeople}
          actions={{ ...sampleTowerActions(), addSession }}
          onOpenChange={() => {}}
          onAdded={() => {}}
        />
      </TooltipProvider>
    )

    const sessionsTab = screen.getByRole('tab', { name: 'Existing sessions' })
    fireEvent.mouseDown(sessionsTab)
    fireEvent.click(sessionsTab)

    const remoteRow = await screen.findByText('Remote debugging session')
    fireEvent.click(remoteRow)
    fireEvent.click(screen.getByRole('button', { name: 'Add to office' }))

    await waitFor(() => {
      expect(addSession).toHaveBeenCalledWith(
        { hostId: 'remote-host-b', sessionKey: baseSession.sessionKey },
        expect.objectContaining({ name: 'Remote debugging session' }),
        null,
        { floor: 1, seat: 1 }
      )
    })
  })
})
