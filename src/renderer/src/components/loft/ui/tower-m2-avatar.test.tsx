// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { TooltipProvider } from '@/components/ui/tooltip'
import { pixelPeople } from '@/lib/pixel-people/pixel-people'
import { PICKABLE_BOT_MASCOT_IDS } from '../../../../../shared/bot-avatar'
import { BOT_AVATAR_OUTFITS } from '../../../../../shared/bots/bot-avatar-outfit'
import { SAMPLE_TOWER_MEMBER_IDS, sampleTowerActions, sampleTowerView } from '../tower-sample-view'
import type { TowerMemberView } from '../tower-view-contract'
import { TowerAddSessionForm } from './TowerAddSessionForm'
import { TowerBadgeActionMenu } from './TowerBadgeActionMenu'
import { TowerBadgeSubDialogs } from './TowerBadgeSubDialogs'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

function makeSessionMember(base: TowerMemberView, avatar = 'mascot:D1'): TowerMemberView {
  return {
    ...base,
    source: {
      kind: 'session',
      hostId: 'local',
      worktreeId: 'wt-1',
      agent: 'claude',
      sessionKeys: ['sess-1']
    },
    avatar: {
      ...base.avatar,
      avatar,
      avatarColor: '#c9b8e8',
      avatarOutfit: null
    }
  }
}

describe('M2 office badge Change Avatar, retired S2 handling, and remove confirm employeeNo', () => {
  it('session member Change Avatar offers PICKABLE_BOT_MASCOT_IDS (no S2), colors, and 9 outfits without Upload/Generate, and saves via setProfile', async () => {
    const view = sampleTowerView({ regular: 4, language: 'en' })
    const sessionMember = makeSessionMember(
      view.members.find((m) => m.memberId === SAMPLE_TOWER_MEMBER_IDS.helium)!
    )
    const setProfile = vi.fn().mockResolvedValue({ ok: true, memberId: sessionMember.memberId })

    render(
      <TooltipProvider>
        <TowerBadgeSubDialogs
          activeDialog="avatar"
          member={sessionMember}
          people={pixelPeople}
          actions={{ ...sampleTowerActions(), setProfile }}
          onClose={() => {}}
        />
      </TooltipProvider>
    )

    // Lists all PICKABLE_BOT_MASCOT_IDS and excludes retired S2
    const mascotButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-tower-mascot]')]
    expect(mascotButtons).toHaveLength(PICKABLE_BOT_MASCOT_IDS.length)
    expect(mascotButtons.some((b) => b.dataset.towerMascot === 'S2')).toBe(false)

    // Pixel-only: NO Upload or Generate controls
    expect(screen.queryByRole('button', { name: 'Upload' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Generate' })).toBeNull()

    // All 9 outfits + No outfit are shown on the selected character
    const outfitGroup = screen.getByRole('group', { name: 'Outfit' })
    expect(outfitGroup.querySelectorAll('button')).toHaveLength(BOT_AVATAR_OUTFITS.length + 1)

    // Pick character, color, and outfit, then Save
    const nextMascot = PICKABLE_BOT_MASCOT_IDS[2]
    fireEvent.click(screen.getByRole('button', { name: nextMascot }))
    fireEvent.click(screen.getByRole('button', { name: 'Mint' }))
    fireEvent.click(screen.getByRole('button', { name: 'Detective' }))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => {
      expect(setProfile).toHaveBeenCalledWith(sessionMember.memberId, {
        avatar: `mascot:${nextMascot}`,
        avatarColor: '#b5e3d8',
        avatarOutfit: 'detective'
      })
    })
  })

  it('session member currently on retired S2 shows S2 with retired badge and drops it after switching away', () => {
    const view = sampleTowerView({ regular: 4, language: 'en' })
    const retiredSession = makeSessionMember(
      view.members.find((m) => m.memberId === SAMPLE_TOWER_MEMBER_IDS.helium)!,
      'mascot:S2'
    )

    render(
      <TooltipProvider>
        <TowerBadgeSubDialogs
          activeDialog="avatar"
          member={retiredSession}
          people={pixelPeople}
          actions={sampleTowerActions()}
          onClose={() => {}}
        />
      </TooltipProvider>
    )

    expect(
      document
        .querySelector('[data-tower-avatar-preview]')
        ?.getAttribute('data-tower-avatar-preview')
    ).toBe('S2')
    expect(document.querySelector('[data-tower-avatar-retired]')).toBeTruthy()
    expect(document.querySelector('[data-tower-mascot="S2"]')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: PICKABLE_BOT_MASCOT_IDS[0] }))
    expect(
      document
        .querySelector('[data-tower-avatar-preview]')
        ?.getAttribute('data-tower-avatar-preview')
    ).toBe(PICKABLE_BOT_MASCOT_IDS[0])
    expect(document.querySelector('[data-tower-avatar-retired]')).toBeNull()
    expect(document.querySelector('[data-tower-mascot="S2"]')).toBeNull()
  })

  it('Bot and Commander badge menus enable Change avatar and open isolated TowerBotAvatarDialog with safe fallback when runtime is absent', async () => {
    const view = sampleTowerView({ regular: 4, language: 'en' })
    const commander = view.members.find((m) => m.memberId === SAMPLE_TOWER_MEMBER_IDS.commander)!

    render(
      <TooltipProvider>
        <TowerBadgeActionMenu
          member={commander}
          floors={view.floors}
          people={pixelPeople}
          actions={sampleTowerActions()}
        />
      </TooltipProvider>
    )

    const trigger = screen.getByLabelText('Member actions')
    fireEvent.pointerDown(trigger)
    fireEvent.click(trigger)

    const changeAvatarItem = await screen.findByText('Change avatar')
    expect(changeAvatarItem.closest('[aria-disabled="true"]')).toBeNull()
    fireEvent.click(changeAvatarItem)

    expect(await screen.findByText(/unavailable in this environment/i)).toBeTruthy()
  })

  it('TowerAddSessionForm lists only PICKABLE_BOT_MASCOT_IDS and excludes retired S2', () => {
    const view = sampleTowerView({ regular: 4, language: 'en' })
    const sessionCandidate = view.candidates.find((c) => c.kind === 'session')!
    if (sessionCandidate.kind !== 'session') {
      throw new Error('Expected session candidate')
    }

    render(
      <TooltipProvider>
        <TowerAddSessionForm
          candidate={sessionCandidate}
          pickedWorktreeId={sessionCandidate.worktreeId}
          pickedWorkspace={sessionCandidate.workspace}
          people={pixelPeople}
          busy={false}
          error={null}
          onBack={() => {}}
          onCancel={() => {}}
          onSubmit={async () => {}}
        />
      </TooltipProvider>
    )

    const images = [...document.querySelectorAll<HTMLImageElement>('img[alt]')]
    expect(images).toHaveLength(PICKABLE_BOT_MASCOT_IDS.length)
    expect(images.some((img) => img.alt === 'S2')).toBe(false)
  })

  it('includes member.employeeNo in the Remove from office confirmation title', () => {
    const view = sampleTowerView({ regular: 4, language: 'en' })
    const helium = view.members.find((m) => m.memberId === SAMPLE_TOWER_MEMBER_IDS.helium)!

    render(
      <TooltipProvider>
        <TowerBadgeSubDialogs
          activeDialog="remove"
          member={helium}
          people={pixelPeople}
          actions={sampleTowerActions()}
          onClose={() => {}}
        />
      </TooltipProvider>
    )

    expect(
      screen.getByText(`Remove ${helium.name} (${helium.employeeNo}) from office?`)
    ).toBeTruthy()
  })

  it('TowerSessionAvatarDialog syncs DOM focus on ArrowRight in the character grid so Enter keeps B1', () => {
    const view = sampleTowerView({ regular: 4, language: 'en' })
    const sessionMember = makeSessionMember(
      view.members.find((m) => m.memberId === SAMPLE_TOWER_MEMBER_IDS.helium)!,
      'mascot:D1'
    )

    render(
      <TooltipProvider>
        <TowerBadgeSubDialogs
          activeDialog="avatar"
          member={sessionMember}
          people={pixelPeople}
          actions={sampleTowerActions()}
          onClose={() => {}}
        />
      </TooltipProvider>
    )

    const tileA1 = document.querySelector<HTMLButtonElement>('[data-tower-mascot="A1"]')!
    tileA1.focus()
    fireEvent.click(tileA1)
    expect(
      document
        .querySelector('[data-tower-avatar-preview]')
        ?.getAttribute('data-tower-avatar-preview')
    ).toBe('A1')

    fireEvent.keyDown(tileA1, { key: 'ArrowRight' })
    const tileB1 = document.querySelector<HTMLButtonElement>('[data-tower-mascot="B1"]')!
    expect(
      document
        .querySelector('[data-tower-avatar-preview]')
        ?.getAttribute('data-tower-avatar-preview')
    ).toBe('B1')
    expect(document.activeElement).toBe(tileB1)

    if (document.activeElement instanceof HTMLElement) {
      fireEvent.click(document.activeElement)
    }
    expect(
      document
        .querySelector('[data-tower-avatar-preview]')
        ?.getAttribute('data-tower-avatar-preview')
    ).toBe('B1')
  })

  it('bounds both TowerSessionAvatarDialog and TowerBotAvatarDialog to viewport height with scrollable body and pinned footer', () => {
    const view = sampleTowerView({ regular: 4, language: 'en' })
    const sessionMember = makeSessionMember(
      view.members.find((m) => m.memberId === SAMPLE_TOWER_MEMBER_IDS.helium)!
    )
    const commander = view.members.find((m) => m.memberId === SAMPLE_TOWER_MEMBER_IDS.commander)!

    const { rerender } = render(
      <TooltipProvider>
        <TowerBadgeSubDialogs
          activeDialog="avatar"
          member={sessionMember}
          people={pixelPeople}
          actions={sampleTowerActions()}
          onClose={() => {}}
        />
      </TooltipProvider>
    )

    const sessionDialog = document.querySelector<HTMLElement>('[data-tower-session-avatar-dialog]')!
    expect(sessionDialog.className).toContain('max-h-[calc(100%-1.5rem)]')
    expect(sessionDialog.querySelector('[data-tower-avatar-scroll]')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Save' })).toBeTruthy()

    rerender(
      <TooltipProvider>
        <TowerBadgeSubDialogs
          activeDialog="avatar"
          member={commander}
          people={pixelPeople}
          actions={sampleTowerActions()}
          onClose={() => {}}
        />
      </TooltipProvider>
    )

    const botDialog = document.querySelector<HTMLElement>('[data-tower-bot-avatar-dialog]')!
    expect(botDialog.className).toContain('max-h-[calc(100%-1.5rem)]')
    expect(botDialog.querySelector('[data-tower-avatar-scroll]')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Done' })).toBeTruthy()
  })
})
