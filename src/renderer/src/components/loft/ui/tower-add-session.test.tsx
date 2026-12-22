// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { TooltipProvider } from '@/components/ui/tooltip'
import { pixelPeople } from '@/lib/pixel-people/pixel-people'
import type { TowerActionResult } from '../tower-view-contract'
import { sampleTowerActions, sampleTowerView } from '../tower-sample-view'
import { TowerAddMemberDialog } from './TowerAddMemberDialog'

afterEach(() => {
  cleanup()
})

describe('TowerAddMemberDialog session selection & SID4 worktreeId capture', () => {
  it('disambiguates identical sessionKeys across hosts and passes { hostId, sessionKey, worktreeId } to addSession', async () => {
    const view = sampleTowerView({ regular: 4, language: 'en' })
    const baseSession = view.candidates.find((c) => c.kind === 'session')!
    if (baseSession.kind !== 'session') {
      throw new Error('Expected session candidate')
    }
    const remoteDuplicate = {
      ...baseSession,
      hostId: 'remote-host-b',
      worktreeId: 'wt-remote-b',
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
          people={pixelPeople}
          actions={{ ...sampleTowerActions(), addSession }}
          onOpenChange={() => {}}
          onAdded={() => {}}
        />
      </TooltipProvider>
    )

    const sessionsTab = screen.getByRole('tab', { name: 'Existing sessions' })
    fireEvent.mouseDown(sessionsTab)
    fireEvent.click(sessionsTab)

    fireEvent.click(await screen.findByText('Remote debugging session'))
    fireEvent.click(screen.getByRole('button', { name: 'Add to office' }))

    await waitFor(() => {
      expect(addSession).toHaveBeenCalledWith(
        {
          hostId: 'remote-host-b',
          sessionKey: baseSession.sessionKey,
          worktreeId: 'wt-remote-b'
        },
        expect.objectContaining({ name: 'Remote debugging session' }),
        null,
        { floor: 1, seat: 1 }
      )
    })
  })

  it.each([
    { pickedWt: 'w3', pickedWs: 'ws-w3', refreshedWt: 'w1', refreshedWs: 'ws-w1' },
    { pickedWt: 'w1', pickedWs: 'ws-w1', refreshedWt: 'w3', refreshedWs: 'ws-w3' }
  ])(
    'preserves captured worktreeId=$pickedWt and displays captured workspace $pickedWs when candidates refresh to $refreshedWt',
    async ({ pickedWt, pickedWs, refreshedWt, refreshedWs }) => {
      const view = sampleTowerView({ regular: 4, language: 'en' })
      const baseSession = view.candidates.find((c) => c.kind === 'session')!
      if (baseSession.kind !== 'session') {
        throw new Error('Expected session candidate')
      }
      const initialCandidate = { ...baseSession, worktreeId: pickedWt, workspace: pickedWs }
      const refreshedCandidate = { ...baseSession, worktreeId: refreshedWt, workspace: refreshedWs }
      const addSession = vi.fn().mockResolvedValue({ ok: true, memberId: 'new-sess-sid4' })

      const { rerender } = render(
        <TooltipProvider>
          <TowerAddMemberDialog
            open
            targetSeat={{ floor: 1, seat: 1 }}
            candidates={[initialCandidate]}
            members={view.members}
            people={pixelPeople}
            actions={{ ...sampleTowerActions(), addSession }}
            onOpenChange={() => {}}
            onAdded={() => {}}
          />
        </TooltipProvider>
      )

      const sessionsTab = screen.getByRole('tab', { name: 'Existing sessions' })
      fireEvent.mouseDown(sessionsTab)
      fireEvent.click(sessionsTab)

      fireEvent.click(await screen.findByText(initialCandidate.title))
      expect(screen.getByText(new RegExp(`^${pickedWs} ·`))).toBeTruthy()
      expect(screen.queryByText(/Live list:/)).toBeNull()

      // Refresh candidates with same (hostId, sessionKey) but different worktreeId & workspace
      rerender(
        <TooltipProvider>
          <TowerAddMemberDialog
            open
            targetSeat={{ floor: 1, seat: 1 }}
            candidates={[refreshedCandidate]}
            members={view.members}
            people={pixelPeople}
            actions={{ ...sampleTowerActions(), addSession }}
            onOpenChange={() => {}}
            onAdded={() => {}}
          />
        </TooltipProvider>
      )

      expect(screen.getByText(new RegExp(`Selected: ${pickedWs} ·`))).toBeTruthy()
      expect(screen.getByText(`Live list: ${refreshedWs}`)).toBeTruthy()

      fireEvent.click(screen.getByRole('button', { name: 'Add to office' }))

      await waitFor(() => {
        expect(addSession).toHaveBeenCalledWith(
          {
            hostId: initialCandidate.hostId,
            sessionKey: initialCandidate.sessionKey,
            worktreeId: pickedWt
          },
          expect.objectContaining({ name: initialCandidate.title }),
          null,
          { floor: 1, seat: 1 }
        )
      })
    }
  )

  it('prompts the user to re-select when addSession returns reason: gone', async () => {
    const view = sampleTowerView({ regular: 4, language: 'en' })
    const baseSession = view.candidates.find((c) => c.kind === 'session')!
    if (baseSession.kind !== 'session') {
      throw new Error('Expected session candidate')
    }
    const addSession = vi
      .fn()
      .mockResolvedValue({ ok: false, reason: 'gone', message: null } satisfies TowerActionResult)

    render(
      <TooltipProvider>
        <TowerAddMemberDialog
          open
          targetSeat={{ floor: 1, seat: 1 }}
          candidates={[baseSession]}
          members={view.members}
          people={pixelPeople}
          actions={{ ...sampleTowerActions(), addSession }}
          onOpenChange={() => {}}
          onAdded={() => {}}
        />
      </TooltipProvider>
    )

    const sessionsTab = screen.getByRole('tab', { name: 'Existing sessions' })
    fireEvent.mouseDown(sessionsTab)
    fireEvent.click(sessionsTab)

    fireEvent.click(await screen.findByText(baseSession.title))
    fireEvent.click(screen.getByRole('button', { name: 'Add to office' }))

    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toContain('choose it again')
    })
  })
})
