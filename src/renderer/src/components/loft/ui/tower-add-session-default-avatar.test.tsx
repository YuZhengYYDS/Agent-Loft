// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { TooltipProvider } from '@/components/ui/tooltip'
import { pixelPeople } from '@/lib/pixel-people/pixel-people'
import {
  mascotAvatar,
  PICKABLE_BOT_MASCOT_IDS,
  type BotMascotId
} from '../../../../../shared/bot-avatar'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../../shared/execution-host/execution-host'
import { sampleTowerActions, sampleTowerView } from '../tower-sample-view'
import type {
  TowerAddCandidate,
  TowerBotCandidate,
  TowerMemberView,
  TowerSessionCandidate
} from '../tower-view-contract'
import { TowerAddMemberDialog } from './TowerAddMemberDialog'

afterEach(() => {
  cleanup()
})

function openSessionForm(sessionTitle: string): void {
  const sessionsTab = screen.getByRole('tab', { name: 'Existing sessions' })
  fireEvent.mouseDown(sessionsTab)
  fireEvent.click(sessionsTab)
  fireEvent.click(screen.getByText(sessionTitle))
}

function selectedMascotId(): string | null {
  const pressed = document.querySelector<HTMLButtonElement>('button[aria-pressed="true"] img')
  return pressed?.getAttribute('alt') ?? null
}

function makeOfficeMember(
  base: TowerMemberView,
  id: string,
  mascotId: BotMascotId,
  overrides: Partial<TowerMemberView> = {}
): TowerMemberView {
  return {
    ...base,
    memberId: id,
    name: `Member ${id}`,
    avatar: {
      ...base.avatar,
      id,
      name: `Member ${id}`,
      avatar: mascotAvatar(mascotId)
    },
    person: { mascotId, outfit: null },
    ...overrides
  }
}

function makeBotCandidate(
  id: string,
  avatar: string | null,
  overrides: Partial<TowerBotCandidate['avatar']> = {}
): TowerBotCandidate {
  return {
    kind: 'bot',
    hostId: LOCAL_EXECUTION_HOST_ID,
    botId: id,
    name: `Bot ${id}`,
    avatar: {
      id,
      hostId: LOCAL_EXECUTION_HOST_ID,
      name: `Bot ${id}`,
      avatar,
      avatarColor: null,
      avatarOutfit: null,
      ...overrides
    },
    agentLabel: 'Claude',
    employeeNo: null
  }
}

describe('Item 10: TowerAddSessionForm default avatar avoids collisions with office members and off-office bots', () => {
  const baseView = sampleTowerView({ regular: 4, language: 'en' })
  const baseMember = baseView.members[0]!
  const baseSession = baseView.candidates.find(
    (c): c is TowerSessionCandidate => c.kind === 'session'
  )!

  it('skips mascots in use by office members (both bot and session members) in PICKABLE_BOT_MASCOT_IDS order', async () => {
    const [m0, m1, m2] = PICKABLE_BOT_MASCOT_IDS
    const members: TowerMemberView[] = [
      makeOfficeMember(baseMember, 'bot-mem', m0, {
        source: { kind: 'bot', hostId: LOCAL_EXECUTION_HOST_ID, botId: 'bot-mem' }
      }),
      makeOfficeMember(baseMember, 'sess-mem', m1, {
        source: {
          kind: 'session',
          hostId: LOCAL_EXECUTION_HOST_ID,
          sessionKeys: ['sess-1'],
          worktreeId: 'wt-1',
          agent: 'claude'
        }
      })
    ]
    const addSession = vi.fn().mockResolvedValue({ ok: true, memberId: 'new-sess' })

    render(
      <TooltipProvider>
        <TowerAddMemberDialog
          open
          targetSeat={null}
          candidates={[baseSession]}
          members={members}
          people={pixelPeople}
          actions={{ ...sampleTowerActions(), addSession }}
          onOpenChange={() => {}}
          onAdded={() => {}}
        />
      </TooltipProvider>
    )

    openSessionForm(baseSession.title)
    expect(selectedMascotId()).toBe(m2)

    fireEvent.click(screen.getByRole('button', { name: 'Add to office' }))
    await waitFor(() => {
      expect(addSession).toHaveBeenCalledWith(
        expect.anything(),
        {
          name: baseSession.title,
          avatar: mascotAvatar(m2),
          avatarColor: null,
          avatarOutfit: null
        },
        null,
        undefined
      )
    })
  })

  it('skips mascots in use by off-office bots (Existing bot candidates)', () => {
    const [m0, m1, m2] = PICKABLE_BOT_MASCOT_IDS
    const members: TowerMemberView[] = [makeOfficeMember(baseMember, 'office-0', m0)]
    const candidates: TowerAddCandidate[] = [
      makeBotCandidate('off-office-1', mascotAvatar(m1)),
      baseSession
    ]

    render(
      <TooltipProvider>
        <TowerAddMemberDialog
          open
          targetSeat={null}
          candidates={candidates}
          members={members}
          people={pixelPeople}
          actions={sampleTowerActions()}
          onOpenChange={() => {}}
          onAdded={() => {}}
        />
      </TooltipProvider>
    )

    openSessionForm(baseSession.title)
    expect(selectedMascotId()).toBe(m2)
  })

  it('counts drawn stand-in mascots as taken for both office members (upload/unknown) and off-office bots (unknown)', () => {
    // PICKABLE_BOT_MASCOT_IDS starts with ['A1', 'B1', 'D1', 'E1', ...].
    // Occupy A1 via upload-avatar office member whose desk stand-in is A1,
    // B1 via off-office bot with unknown mascot:Q9 (stand-in B1),
    // and D1 via off-office bot with unknown mascot:Z9 (stand-in D1) -> must skip all three and pick E1.
    const members: TowerMemberView[] = [
      makeOfficeMember(baseMember, 'upload-standin', 'A1', {
        avatar: {
          ...baseMember.avatar,
          id: 'upload-standin',
          avatar: 'upload:v-1'
        },
        person: { mascotId: 'A1', outfit: null }
      })
    ]
    const candidates: TowerAddCandidate[] = [
      makeBotCandidate('unknown-q9', 'mascot:Q9'),
      makeBotCandidate('unknown-z9', 'mascot:Z9'),
      baseSession
    ]

    render(
      <TooltipProvider>
        <TowerAddMemberDialog
          open
          targetSeat={null}
          candidates={candidates}
          members={members}
          people={pixelPeople}
          actions={sampleTowerActions()}
          onOpenChange={() => {}}
          onAdded={() => {}}
        />
      </TooltipProvider>
    )

    openSessionForm(baseSession.title)
    expect(selectedMascotId()).toBe('E1')
  })

  it('falls back cleanly to PICKABLE_BOT_MASCOT_IDS[0] when all 31 pickable mascots are taken (even with mixed colors/outfits)', () => {
    // Mix custom colors & outfits across taken entries to ensure fallback still picks index 0 (A1).
    const members: TowerMemberView[] = PICKABLE_BOT_MASCOT_IDS.slice(0, 20).map((id, idx) =>
      makeOfficeMember(baseMember, `mem-${idx}`, id, {
        avatar: {
          ...baseMember.avatar,
          id: `mem-${idx}`,
          avatar: mascotAvatar(id),
          avatarColor: idx % 2 === 0 ? null : '#f4c4cf',
          avatarOutfit: idx % 3 === 0 ? 'tie' : null
        },
        person: { mascotId: id, outfit: idx % 3 === 0 ? 'tie' : null }
      })
    )
    const botCandidates: TowerBotCandidate[] = PICKABLE_BOT_MASCOT_IDS.slice(20).map((id, idx) =>
      makeBotCandidate(`off-${idx}`, mascotAvatar(id), {
        avatarColor: '#b5e3d8',
        avatarOutfit: 'artist'
      })
    )

    render(
      <TooltipProvider>
        <TowerAddMemberDialog
          open
          targetSeat={null}
          candidates={[...botCandidates, baseSession]}
          members={members}
          people={pixelPeople}
          actions={sampleTowerActions()}
          onOpenChange={() => {}}
          onAdded={() => {}}
        />
      </TooltipProvider>
    )

    openSessionForm(baseSession.title)
    expect(selectedMascotId()).toBe(PICKABLE_BOT_MASCOT_IDS[0])
  })

  it('computes default mascot once on form open so live member/candidate changes do not cause selection to jump', () => {
    const [m0, m1, m2] = PICKABLE_BOT_MASCOT_IDS
    const initialMembers: TowerMemberView[] = [makeOfficeMember(baseMember, 'mem-0', m0)]

    const { rerender } = render(
      <TooltipProvider>
        <TowerAddMemberDialog
          open
          targetSeat={null}
          candidates={[baseSession]}
          members={initialMembers}
          people={pixelPeople}
          actions={sampleTowerActions()}
          onOpenChange={() => {}}
          onAdded={() => {}}
        />
      </TooltipProvider>
    )

    openSessionForm(baseSession.title)
    expect(selectedMascotId()).toBe(m1)

    // Live updates while form stays open: m0 leaves AND another member takes m1 + off-office bot takes m2
    rerender(
      <TooltipProvider>
        <TowerAddMemberDialog
          open
          targetSeat={null}
          candidates={[makeBotCandidate('late-bot', mascotAvatar(m2)), baseSession]}
          members={[makeOfficeMember(baseMember, 'late-mem', m1)]}
          people={pixelPeople}
          actions={sampleTowerActions()}
          onOpenChange={() => {}}
          onAdded={() => {}}
        />
      </TooltipProvider>
    )

    // Selection must remain frozen at m1 and never jump
    expect(selectedMascotId()).toBe(m1)
  })
})
