// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { TooltipProvider } from '@/components/ui/tooltip'
import { pixelPeople } from '@/lib/pixel-people/pixel-people'
import { PICKABLE_BOT_MASCOT_IDS } from '../../../../../shared/bot-avatar'
import { DEFAULT_BOT_AVATAR_COLOR } from '../../../../../shared/bots/bot-avatar-color'
import { BOT_AVATAR_OUTFITS, wornBotOutfit } from '../../../../../shared/bots/bot-avatar-outfit'
import { avatarMascotId } from '../../../../../shared/tower/tower-stand-in-mascot'
import type { TowerMemberProfile } from '../../../../../shared/tower/tower-state-contract'
import { SAMPLE_TOWER_MEMBER_IDS, sampleTowerActions, sampleTowerView } from '../tower-sample-view'
import type { TowerMemberView } from '../tower-view-contract'
import { TowerAddSessionForm } from './TowerAddSessionForm'
import { TowerBadgeActionMenu } from './TowerBadgeActionMenu'
import { TowerBadgeSubDialogs } from './TowerBadgeSubDialogs'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

function makeSessionMember(
  base: TowerMemberView,
  avatar = 'mascot:D1',
  avatarColor: string | null = '#c9b8e8',
  avatarOutfit: string | null = null
): TowerMemberView {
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
      avatarColor,
      avatarOutfit
    },
    person: {
      mascotId: avatarMascotId(avatar) ?? base.person.mascotId,
      outfit: wornBotOutfit(avatarOutfit)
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

    // Pick a different character (E1 != initial D1), color, and outfit, then Save
    const nextMascot = PICKABLE_BOT_MASCOT_IDS[3]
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

describe('Rule A: TowerSessionAvatarDialog sparse setProfile + live preview (8-row table)', () => {
  type RuleACase = {
    row: number
    label: string
    initial: { avatar: string; color: string | null; outfit: string | null }
    externalBefore?: { avatar: string; color: string | null; outfit: string | null }
    userActions: () => void
    externalAfter?: { avatar: string; color: string | null; outfit: string | null }
    expectedPreview: { mascot: string; color: string | null; outfit: string | null }
    expectedPatch: Partial<TowerMemberProfile> | null
  }

  const cases: readonly RuleACase[] = [
    {
      row: 1,
      label: 'Z9 + #b5e3d8 + new-shirt saved untouched -> no setProfile call',
      initial: { avatar: 'mascot:Z9', color: '#b5e3d8', outfit: 'new-shirt' },
      userActions: () => {},
      expectedPreview: { mascot: 'D1', color: '#b5e3d8', outfit: null },
      expectedPatch: null
    },
    {
      row: 2,
      label: 'Z9 + null + new-shirt, pick Pink -> patches only avatarColor',
      initial: { avatar: 'mascot:Z9', color: null, outfit: 'new-shirt' },
      userActions: () => {
        fireEvent.click(screen.getByRole('button', { name: 'Pink' }))
      },
      expectedPreview: { mascot: 'D1', color: '#f4c4cf', outfit: null },
      expectedPatch: { avatarColor: '#f4c4cf' }
    },
    {
      row: 3,
      label: 'Z9 + null + new-shirt, pick Tie -> patches only avatarOutfit',
      initial: { avatar: 'mascot:Z9', color: null, outfit: 'new-shirt' },
      userActions: () => {
        fireEvent.click(screen.getByRole('button', { name: 'Tie' }))
      },
      expectedPreview: { mascot: 'D1', color: null, outfit: 'tie' },
      expectedPatch: { avatarOutfit: 'tie' }
    },
    {
      row: 4,
      label: 'S2 + null + null, pick F2 -> patches only avatar',
      initial: { avatar: 'mascot:S2', color: null, outfit: null },
      userActions: () => {
        fireEvent.click(screen.getByRole('button', { name: 'F2' }))
      },
      expectedPreview: { mascot: 'F2', color: null, outfit: null },
      expectedPatch: { avatar: 'mascot:F2' }
    },
    {
      row: 5,
      label:
        'S2 updated externally to F2+artist while open, user picks Mint -> live preview + only avatarColor',
      initial: { avatar: 'mascot:S2', color: null, outfit: null },
      externalBefore: { avatar: 'mascot:F2', color: null, outfit: 'artist' },
      userActions: () => {
        fireEvent.click(screen.getByRole('button', { name: 'Mint' }))
      },
      expectedPreview: { mascot: 'F2', color: '#b5e3d8', outfit: 'artist' },
      expectedPatch: { avatarColor: '#b5e3d8' }
    },
    {
      row: 6,
      label: 'S2 user picks B1 then external updates to F2 -> keeps B1 and patches avatar B1',
      initial: { avatar: 'mascot:S2', color: null, outfit: null },
      userActions: () => {
        fireEvent.click(screen.getByRole('button', { name: 'B1' }))
      },
      externalAfter: { avatar: 'mascot:F2', color: null, outfit: null },
      expectedPreview: { mascot: 'B1', color: null, outfit: null },
      expectedPatch: { avatar: 'mascot:B1' }
    },
    {
      row: 7,
      label: 'A1 + #f4c4cf + tie, user picks Sky (default) -> patches only avatarColor: null',
      initial: { avatar: 'mascot:A1', color: '#f4c4cf', outfit: 'tie' },
      userActions: () => {
        fireEvent.click(screen.getByRole('button', { name: 'Sky' }))
      },
      expectedPreview: { mascot: 'A1', color: null, outfit: 'tie' },
      expectedPatch: { avatarColor: null }
    },
    {
      row: 8,
      label: 'A1 + null + null, user picks B1 then back to A1 -> no setProfile call',
      initial: { avatar: 'mascot:A1', color: null, outfit: null },
      userActions: () => {
        fireEvent.click(screen.getByRole('button', { name: 'B1' }))
        fireEvent.click(screen.getByRole('button', { name: 'A1' }))
      },
      expectedPreview: { mascot: 'A1', color: null, outfit: null },
      expectedPatch: null
    },
    {
      row: 9,
      label: 'explicit #b3dbf4 + re-click already-pressed Sky -> no setProfile call',
      initial: { avatar: 'mascot:A1', color: '#b3dbf4', outfit: 'tie' },
      userActions: () => {
        fireEvent.click(screen.getByRole('button', { name: 'Sky' }))
      },
      expectedPreview: { mascot: 'A1', color: '#b3dbf4', outfit: 'tie' },
      expectedPatch: null
    },
    {
      row: 10,
      label: 'stored null + click Sky (default) -> no setProfile call',
      initial: { avatar: 'mascot:A1', color: null, outfit: 'tie' },
      userActions: () => {
        fireEvent.click(screen.getByRole('button', { name: 'Sky' }))
      },
      expectedPreview: { mascot: 'A1', color: null, outfit: 'tie' },
      expectedPatch: null
    },
    {
      row: 11,
      label: 'explicit #b3dbf4 -> Pink -> Sky -> returns to unchanged -> no setProfile call',
      initial: { avatar: 'mascot:A1', color: '#b3dbf4', outfit: 'tie' },
      userActions: () => {
        fireEvent.click(screen.getByRole('button', { name: 'Pink' }))
        fireEvent.click(screen.getByRole('button', { name: 'Sky' }))
      },
      expectedPreview: { mascot: 'A1', color: '#b3dbf4', outfit: 'tie' },
      expectedPatch: null
    }
  ]

  it.each(cases)('Row $row: $label', async (entry) => {
    const view = sampleTowerView({ regular: 4, language: 'en' })
    const base = view.members.find((m) => m.memberId === SAMPLE_TOWER_MEMBER_IDS.helium)!
    const setProfile = vi.fn().mockResolvedValue({ ok: true, memberId: base.memberId })
    const onClose = vi.fn()
    const actions = { ...sampleTowerActions(), setProfile }
    const portraitSpy = vi.spyOn(pixelPeople, 'portraitUrl')

    const initialMember = makeSessionMember(
      base,
      entry.initial.avatar,
      entry.initial.color,
      entry.initial.outfit
    )
    const { rerender } = render(
      <TooltipProvider>
        <TowerBadgeSubDialogs
          activeDialog="avatar"
          member={initialMember}
          people={pixelPeople}
          actions={actions}
          onClose={onClose}
        />
      </TooltipProvider>
    )

    if (entry.externalBefore) {
      const updatedMember = makeSessionMember(
        base,
        entry.externalBefore.avatar,
        entry.externalBefore.color,
        entry.externalBefore.outfit
      )
      rerender(
        <TooltipProvider>
          <TowerBadgeSubDialogs
            activeDialog="avatar"
            member={updatedMember}
            people={pixelPeople}
            actions={actions}
            onClose={onClose}
          />
        </TooltipProvider>
      )
    }

    const callsBeforeUser = portraitSpy.mock.calls.length
    entry.userActions()
    let callsAfterLastStep = portraitSpy.mock.calls.slice(callsBeforeUser)

    if (entry.externalAfter) {
      const callsBeforeExternalAfter = portraitSpy.mock.calls.length
      const updatedMember = makeSessionMember(
        base,
        entry.externalAfter.avatar,
        entry.externalAfter.color,
        entry.externalAfter.outfit
      )
      rerender(
        <TooltipProvider>
          <TowerBadgeSubDialogs
            activeDialog="avatar"
            member={updatedMember}
            people={pixelPeople}
            actions={actions}
            onClose={onClose}
          />
        </TooltipProvider>
      )
      callsAfterLastStep = portraitSpy.mock.calls.slice(callsBeforeExternalAfter)
    }
    const relevantCalls =
      callsAfterLastStep.length > 0 ? callsAfterLastStep : portraitSpy.mock.calls

    // Verify preview attributes and PixelMascotTile rendered props (color + portrait spec)
    const preview = document.querySelector<HTMLElement>('[data-tower-avatar-preview]')!
    expect(preview.getAttribute('data-tower-avatar-preview')).toBe(entry.expectedPreview.mascot)
    expect(preview.getAttribute('data-tower-avatar-color')).toBe(entry.expectedPreview.color ?? '')
    expect(preview.getAttribute('data-tower-avatar-outfit')).toBe(
      entry.expectedPreview.outfit ?? ''
    )

    const previewTile = preview.firstElementChild
    expect(previewTile instanceof HTMLElement).toBe(true)
    if (previewTile instanceof HTMLElement) {
      const expectedHex = (entry.expectedPreview.color ?? DEFAULT_BOT_AVATAR_COLOR).toLowerCase()
      const tileBg = previewTile.style.backgroundColor.toLowerCase()
      // happy-dom preserves hex or converts to rgb(); verify via temporary span normalization
      const probe = document.createElement('span')
      probe.style.backgroundColor = expectedHex
      expect(tileBg).toBe(probe.style.backgroundColor.toLowerCase())
    }

    // Verify PixelMascotTile requested the exact mascot + outfit from pixelPeople
    const heroCall = relevantCalls.find(
      ([spec]) =>
        spec.mascotId === entry.expectedPreview.mascot &&
        spec.outfit === entry.expectedPreview.outfit
    )
    expect(heroCall).toBeDefined()

    // Click Save and verify exact sparse patch (or no call)
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
    if (entry.expectedPatch === null) {
      expect(setProfile).not.toHaveBeenCalled()
    } else {
      expect(setProfile).toHaveBeenCalledTimes(1)
      expect(setProfile).toHaveBeenCalledWith(base.memberId, entry.expectedPatch)
    }
  })
})
