// @vitest-environment happy-dom
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { BotAvatar } from '@/components/bots/BotAvatar'
import { TooltipProvider } from '@/components/ui/tooltip'
import { pixelPeople } from '@/lib/pixel-people/pixel-people'
import { DEFAULT_BOT_AVATAR_COLOR } from '../../../../../shared/bots/bot-avatar-color'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../../shared/execution-host/execution-host'
import {
  TOWER_FLOOR_HEIGHT,
  TOWER_FLOOR_WIDTH,
  TOWER_GROUND_HEIGHT,
  TOWER_ROOF_HEIGHT
} from '../scene/tower-scene-contract'
import { towerScene } from '../scene/tower-scene'
import { SAMPLE_TOWER_MEMBER_IDS, sampleTowerActions, sampleTowerView } from '../tower-sample-view'
import type { TowerBotCandidate } from '../tower-view-contract'
import { TowerBotCandidateList } from './TowerAddCandidateLists'
import { TowerAddMemberDialog } from './TowerAddMemberDialog'
import { TowerBadgeSubDialogs } from './TowerBadgeSubDialogs'
import { TowerEmployeeBadge } from './TowerEmployeeBadge'
import { TowerMemberDirectory } from './TowerMemberDirectory'
import { TowerVacantCommanderCard } from './TowerVacantCommanderCard'
import { computeTowerViewportMetrics } from './tower-presentation'

const TINY_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

const TOWER_DIMS = {
  floorWidth: TOWER_FLOOR_WIDTH,
  floorHeight: TOWER_FLOOR_HEIGHT,
  roofHeight: TOWER_ROOF_HEIGHT,
  groundHeight: TOWER_GROUND_HEIGHT
} as const

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  if ('api' in window) {
    Reflect.deleteProperty(window, 'api')
  }
})

describe('Item 1 (Spec D7): Existing-Bot candidate row avatar parity with BotAvatar', () => {
  it('matches BotAvatar across all 8 required rows (C2+tie, U1+artist, S2+reviewer, Z9+tie, Q9+artist, D1 plain, upload, emoji)', async () => {
    Object.defineProperty(window, 'api', {
      configurable: true,
      writable: true,
      value: {
        runtime: {
          call: vi.fn(async (request: { method: string }) => {
            if (request.method === 'bots.avatar.read') {
              return { ok: true, result: { png: TINY_PNG_BASE64 } }
            }
            return { ok: true, result: {} }
          })
        }
      }
    })

    const rows: readonly {
      id: string
      name: string
      avatar: string
      outfit: string | null
      color: string | null
      kind: 'mascot' | 'upload' | 'emoji'
      expectedMascotId?: string
      expectedOutfit?: string | null
    }[] = [
      {
        id: 'c2',
        name: 'Bot C2',
        avatar: 'mascot:C2',
        outfit: 'tie',
        color: '#c9b8e8',
        kind: 'mascot',
        expectedMascotId: 'C2',
        expectedOutfit: 'tie'
      },
      {
        id: 'u1',
        name: 'Bot U1',
        avatar: 'mascot:U1',
        outfit: 'artist',
        color: '#b5e3d8',
        kind: 'mascot',
        expectedMascotId: 'U1',
        expectedOutfit: 'artist'
      },
      {
        id: 's2',
        name: 'Bot S2',
        avatar: 'mascot:S2',
        outfit: 'reviewer',
        color: '#f8cfa8',
        kind: 'mascot',
        expectedMascotId: 'S2',
        expectedOutfit: 'reviewer'
      },
      {
        id: 'z9',
        name: 'Bot Z9',
        avatar: 'mascot:Z9',
        outfit: 'tie',
        color: '#b3dbf4',
        kind: 'mascot',
        expectedMascotId: 'D1',
        expectedOutfit: 'tie'
      },
      {
        id: 'q9',
        name: 'Bot Q9',
        avatar: 'mascot:Q9',
        outfit: 'artist',
        color: '#f4c4cf',
        kind: 'mascot',
        expectedMascotId: 'B1',
        expectedOutfit: 'artist'
      },
      {
        id: 'd1',
        name: 'Bot D1',
        avatar: 'mascot:D1',
        outfit: null,
        color: '#c5dfb5',
        kind: 'mascot',
        expectedMascotId: 'D1',
        expectedOutfit: null
      },
      {
        id: 'upload',
        name: 'Bot Upload',
        avatar: 'upload:v-acc-1',
        outfit: null,
        color: null,
        kind: 'upload'
      },
      {
        id: 'emoji',
        name: 'Bot Emoji',
        avatar: '🦊',
        outfit: null,
        color: null,
        kind: 'emoji'
      }
    ]

    const candidates: TowerBotCandidate[] = rows.map((entry) => ({
      kind: 'bot',
      hostId: LOCAL_EXECUTION_HOST_ID,
      botId: `bot-${entry.id}`,
      name: entry.name,
      avatar: {
        id: `bot-${entry.id}`,
        hostId: LOCAL_EXECUTION_HOST_ID,
        name: entry.name,
        avatar: entry.avatar,
        avatarColor: entry.color,
        avatarOutfit: entry.outfit
      },
      agentLabel: 'Claude',
      employeeNo: null
    }))

    const portraitSpy = vi.spyOn(pixelPeople, 'portraitUrl')
    render(
      <TowerBotCandidateList
        candidates={candidates}
        busy={false}
        error={null}
        onAddBot={() => {}}
      />
    )

    const candidateMascotSpecs = portraitSpy.mock.calls.map(([spec]) => ({
      mascotId: spec.mascotId,
      outfit: spec.outfit
    }))
    const expectedMascotSpecs = rows
      .filter((entry) => entry.kind === 'mascot')
      .map((entry) => ({
        mascotId: entry.expectedMascotId,
        outfit: entry.expectedOutfit
      }))
    expect(candidateMascotSpecs).toEqual(expectedMascotSpecs)

    // Upload row loads the exact PNG data URL matching BotAvatar (no generic icon)
    const uploadRow = document.querySelector<HTMLElement>(
      `[data-tower-bot-candidate="${LOCAL_EXECUTION_HOST_ID}:bot-upload"]`
    )!
    await waitFor(() => {
      const img = uploadRow.querySelector<HTMLImageElement>('img')
      expect(img?.getAttribute('src')).toBe(`data:image/png;base64,${TINY_PNG_BASE64}`)
    })
    expect(uploadRow.querySelector('svg')).toBeNull()

    // Emoji row renders the emoji directly (no generic icon)
    const emojiRow = document.querySelector<HTMLElement>(
      `[data-tower-bot-candidate="${LOCAL_EXECUTION_HOST_ID}:bot-emoji"]`
    )!
    expect(emojiRow.textContent).toContain('🦊')
    expect(emojiRow.querySelector('svg')).toBeNull()

    // Every mascot row renders pixelated img with matching backgroundColor and no generic SVG
    for (const entry of rows.filter((item) => item.kind === 'mascot')) {
      const row = document.querySelector<HTMLElement>(
        `[data-tower-bot-candidate="${LOCAL_EXECUTION_HOST_ID}:bot-${entry.id}"]`
      )!
      const img = row.querySelector<HTMLImageElement>('img')
      expect(img?.style.imageRendering).toBe('pixelated')
      expect(row.querySelector('svg')).toBeNull()
    }

    // Compare directly against BotAvatar rendered on the exact same 8 subjects
    portraitSpy.mockClear()
    cleanup()
    render(
      <div>
        {candidates.map((candidate) => (
          <div key={candidate.botId} data-ref-bot={candidate.botId}>
            <BotAvatar bot={candidate.avatar} className="size-8 shrink-0 rounded-md" />
          </div>
        ))}
      </div>
    )
    const refMascotSpecs = portraitSpy.mock.calls.map(([spec]) => ({
      mascotId: spec.mascotId,
      outfit: spec.outfit
    }))
    expect(candidateMascotSpecs).toEqual(refMascotSpecs)

    const refUpload = document.querySelector<HTMLElement>('[data-ref-bot="bot-upload"]')!
    await waitFor(() => {
      expect(refUpload.querySelector<HTMLImageElement>('img')?.getAttribute('src')).toBe(
        `data:image/png;base64,${TINY_PNG_BASE64}`
      )
    })
    const refEmoji = document.querySelector<HTMLElement>('[data-ref-bot="bot-emoji"]')!
    expect(refEmoji.textContent).toContain('🦊')
  })
})

describe('Item 3: Max integer device-pixel scale fitting actual stage inner width', () => {
  it.each([
    { innerWidth: 282, dpr: 3.456, expectedScale: 2, expectedCssWidth: 222 },
    { innerWidth: 176, dpr: 2.488, expectedScale: 1, expectedCssWidth: 154 },
    { innerWidth: 355, dpr: 1, expectedScale: 1, expectedCssWidth: 384 },
    { innerWidth: 535, dpr: 1, expectedScale: 1, expectedCssWidth: 384 },
    { innerWidth: 1072, dpr: 2, expectedScale: 5, expectedCssWidth: 960 }
  ])(
    'innerWidth=$innerWidth @ dpr=$dpr -> pixelScale=$expectedScale, cssWidth=$expectedCssWidth',
    ({ innerWidth, dpr, expectedScale, expectedCssWidth }) => {
      const metrics = computeTowerViewportMetrics(
        innerWidth,
        dpr,
        towerScene.pickPixelScale,
        TOWER_DIMS
      )
      expect(metrics.pixelScale).toBe(expectedScale)
      expect(metrics.cssWidth).toBe(expectedCssWidth)
    }
  )
})

describe('Item 5: tower.details.gettingSetUp, tower.badgeMenu.removeTitle, and bots.new.retiredAvatar wording', () => {
  it('uses updated wording across en/zh/zh-Hant', () => {
    const localesDir = path.resolve(__dirname, '../../../i18n/locales')
    const readLocale = (filename: string) =>
      JSON.parse(readFileSync(path.join(localesDir, filename), 'utf8'))
    const en = readLocale('en.json')
    const zh = readLocale('zh.json')
    const zhHant = readLocale('zh-Hant.json')

    expect(en.tower.details.gettingSetUp).toBe('Onboarding')
    expect(zh.tower.details.gettingSetUp).toBe('入职准备')
    expect(zhHant.tower.details.gettingSetUp).toBe('入職準備')

    expect(en.tower.badgeMenu.removeTitle).toBe('Remove {{name}} ({{employeeNo}}) from office?')
    expect(zh.tower.badgeMenu.removeTitle).toBe('将 {{name}}（{{employeeNo}}）从办公室移出？')
    expect(zhHant.tower.badgeMenu.removeTitle).toBe('將 {{name}}（{{employeeNo}}）從辦公室移出？')

    expect(zhHant.bots.new.retiredAvatar).toBe('目前頭像（已下架）')
  })
})

describe('Item 6: TowerAddMemberDialog & TowerAddSessionForm bounded layout for 600x400', () => {
  it('bounds dialog height with scrollable candidate list and session profile form + pinned footer', async () => {
    const view = sampleTowerView({ regular: 4, language: 'en' })
    render(
      <TooltipProvider>
        <TowerAddMemberDialog
          open
          targetSeat={null}
          candidates={view.candidates}
          members={view.members}
          people={pixelPeople}
          actions={sampleTowerActions()}
          onOpenChange={() => {}}
          onAdded={() => {}}
        />
      </TooltipProvider>
    )

    const dialog = document.querySelector<HTMLElement>('[data-tower-add-member-dialog]')!
    expect(dialog.className).toContain('max-h-[calc(100%-1.5rem)]')
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeTruthy()

    // Switch to Existing sessions and pick a session to open TowerAddSessionForm
    const sessionsTab = screen.getByRole('tab', { name: 'Existing sessions' })
    fireEvent.mouseDown(sessionsTab)
    fireEvent.click(sessionsTab)
    const sessionCandidate = view.candidates.find((item) => item.kind === 'session')!
    if (sessionCandidate.kind !== 'session') {
      throw new Error('Expected sample session candidate')
    }
    fireEvent.click(await screen.findByText(sessionCandidate.title))

    expect(document.querySelector('[data-tower-add-session-scroll]')).toBeTruthy()
    expect(document.querySelector('[data-tower-add-session-footer]')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Add to office' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeTruthy()
  })
})

function normalizeCssColor(color: string): string {
  const probe = document.createElement('span')
  probe.style.backgroundColor = color
  return probe.style.backgroundColor.toLowerCase()
}

describe('Item 7: empty avatarColor uses DEFAULT_BOT_AVATAR_COLOR in badge, directory, and vacant commander card (light & dark)', () => {
  it.each(['light', 'dark'] as const)(
    'paints DEFAULT_BOT_AVATAR_COLOR when empty and preserves explicit color in %s theme',
    (theme) => {
      const view = sampleTowerView({ regular: 4, language: 'en' })
      const emptyColorMember = {
        ...view.members.find((m) => m.memberId === SAMPLE_TOWER_MEMBER_IDS.helium)!,
        avatar: {
          ...view.members.find((m) => m.memberId === SAMPLE_TOWER_MEMBER_IDS.helium)!.avatar,
          avatarColor: null
        }
      }
      const explicitColorMember = {
        ...view.members.find((m) => m.memberId === SAMPLE_TOWER_MEMBER_IDS.opus)!,
        avatar: {
          ...view.members.find((m) => m.memberId === SAMPLE_TOWER_MEMBER_IDS.opus)!.avatar,
          avatarColor: '#f4c4cf'
        }
      }
      const testFloors = view.floors.map((floor) =>
        floor.kind === 'regular'
          ? {
              ...floor,
              seats: [emptyColorMember, explicitColorMember, null, null, null]
            }
          : { ...floor, commander: null }
      )
      const expectedDefault = normalizeCssColor(DEFAULT_BOT_AVATAR_COLOR)
      const expectedExplicit = normalizeCssColor('#f4c4cf')

      render(
        <div className={theme === 'dark' ? 'dark' : ''}>
          <TooltipProvider>
            <div data-testid="badge-empty">
              <TowerEmployeeBadge
                member={emptyColorMember}
                floors={testFloors}
                people={pixelPeople}
                actions={sampleTowerActions()}
              />
            </div>
            <div data-testid="badge-explicit">
              <TowerEmployeeBadge
                member={explicitColorMember}
                floors={testFloors}
                people={pixelPeople}
                actions={sampleTowerActions()}
              />
            </div>
            <div data-testid="directory">
              <TowerMemberDirectory
                floors={testFloors}
                people={pixelPeople}
                onSelectMember={() => {}}
              />
            </div>
            <div data-testid="vacant-commander">
              <TowerVacantCommanderCard
                floor={2}
                members={[emptyColorMember, explicitColorMember]}
                people={pixelPeople}
                actions={sampleTowerActions()}
                onAssigned={() => {}}
              />
            </div>
          </TooltipProvider>
        </div>
      )

      const badgeEmptyFrame = screen
        .getByTestId('badge-empty')
        .querySelector<HTMLElement>('[data-tower-portrait-frame]')!
      expect(badgeEmptyFrame.style.backgroundColor.toLowerCase()).toBe(expectedDefault)

      const badgeExplicitFrame = screen
        .getByTestId('badge-explicit')
        .querySelector<HTMLElement>('[data-tower-portrait-frame]')!
      expect(badgeExplicitFrame.style.backgroundColor.toLowerCase()).toBe(expectedExplicit)

      const dirFrames = [
        ...screen
          .getByTestId('directory')
          .querySelectorAll<HTMLElement>('[data-tower-portrait-frame]')
      ]
      expect(dirFrames).toHaveLength(2)
      expect(dirFrames[0].style.backgroundColor.toLowerCase()).toBe(expectedDefault)
      expect(dirFrames[1].style.backgroundColor.toLowerCase()).toBe(expectedExplicit)

      const vacantFrames = [
        ...screen
          .getByTestId('vacant-commander')
          .querySelectorAll<HTMLElement>('[data-tower-portrait-frame]')
      ]
      expect(vacantFrames).toHaveLength(2)
      expect(vacantFrames[0].style.backgroundColor.toLowerCase()).toBe(expectedDefault)
      expect(vacantFrames[1].style.backgroundColor.toLowerCase()).toBe(expectedExplicit)
    }
  )
})

describe('Item 8: Set Role dialog skips setRole when unchanged and submits only real edits or clears', () => {
  it('closes without calling setRole when saved untouched on a template-titled member', async () => {
    const view = sampleTowerView({ regular: 4, language: 'en' })
    const member = {
      ...view.members.find((m) => m.memberId === SAMPLE_TOWER_MEMBER_IDS.helium)!,
      role: 'Pixel Art Lead'
    }
    const setRole = vi.fn().mockResolvedValue({ ok: true, memberId: member.memberId })
    const onClose = vi.fn()

    render(
      <TooltipProvider>
        <TowerBadgeSubDialogs
          activeDialog="role"
          member={member}
          people={pixelPeople}
          actions={{ ...sampleTowerActions(), setRole }}
          onClose={onClose}
        />
      </TooltipProvider>
    )

    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
    expect(setRole).not.toHaveBeenCalled()
  })

  it('calls setRole once with trimmed value when changed, and with null when cleared', async () => {
    const view = sampleTowerView({ regular: 4, language: 'en' })
    const member = {
      ...view.members.find((m) => m.memberId === SAMPLE_TOWER_MEMBER_IDS.helium)!,
      role: 'Pixel Art Lead'
    }
    const setRole = vi.fn().mockResolvedValue({ ok: true, memberId: member.memberId })

    const { unmount } = render(
      <TooltipProvider>
        <TowerBadgeSubDialogs
          activeDialog="role"
          member={member}
          people={pixelPeople}
          actions={{ ...sampleTowerActions(), setRole }}
          onClose={() => {}}
        />
      </TooltipProvider>
    )

    const input = screen.getByLabelText('Set role')
    fireEvent.change(input, { target: { value: '  Staff Designer  ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(setRole).toHaveBeenCalledTimes(1))
    expect(setRole).toHaveBeenCalledWith(member.memberId, 'Staff Designer')

    unmount()
    setRole.mockClear()

    render(
      <TooltipProvider>
        <TowerBadgeSubDialogs
          activeDialog="role"
          member={member}
          people={pixelPeople}
          actions={{ ...sampleTowerActions(), setRole }}
          onClose={() => {}}
        />
      </TooltipProvider>
    )

    fireEvent.change(screen.getByLabelText('Set role'), { target: { value: '   ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(setRole).toHaveBeenCalledTimes(1))
    expect(setRole).toHaveBeenCalledWith(member.memberId, null)
  })

  it.each([
    { label: 'template role', openedRole: 'PR 评审' },
    { label: 'custom role', openedRole: '主程' }
  ])(
    'skips setRole when member.role changes concurrently to "并发改岗" while dialog stays open ($label)',
    async ({ openedRole }) => {
      const view = sampleTowerView({ regular: 4, language: 'zh' })
      const baseMember = view.members.find((m) => m.memberId === SAMPLE_TOWER_MEMBER_IDS.helium)!
      const openedMember = { ...baseMember, role: openedRole }
      const updatedMember = { ...baseMember, role: '并发改岗' }
      const setRole = vi.fn().mockResolvedValue({ ok: true, memberId: baseMember.memberId })
      const onClose = vi.fn()

      const { rerender } = render(
        <TooltipProvider>
          <TowerBadgeSubDialogs
            activeDialog="role"
            member={openedMember}
            people={pixelPeople}
            actions={{ ...sampleTowerActions(), setRole }}
            onClose={onClose}
          />
        </TooltipProvider>
      )

      rerender(
        <TooltipProvider>
          <TowerBadgeSubDialogs
            activeDialog="role"
            member={updatedMember}
            people={pixelPeople}
            actions={{ ...sampleTowerActions(), setRole }}
            onClose={onClose}
          />
        </TooltipProvider>
      )

      fireEvent.click(screen.getByRole('button', { name: 'Save' }))
      await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
      expect(setRole).not.toHaveBeenCalled()
    }
  )
})
