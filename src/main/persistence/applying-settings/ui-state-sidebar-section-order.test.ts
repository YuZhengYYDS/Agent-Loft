import { describe, expect, it, vi } from 'vitest'
import { getDefaultPersistedState } from '../../../shared/loft-profiles/constants'
import type { PersistedState } from '../../../shared/loft-profiles/persisted-state-types'
import { getPersistedUI } from './ui-state-read'
import { updatePersistedUI } from './ui-state-update'

function makeState(uiOverrides: Record<string, unknown>): PersistedState {
  const base = getDefaultPersistedState('/fixture')
  const parsed: PersistedState = JSON.parse(
    JSON.stringify({
      ...base,
      ui: {
        ...base.ui,
        ...uiOverrides
      }
    })
  )
  return parsed
}

describe('sidebarSectionOrder and legacy sidebarProjectsFirst consistency', () => {
  it('syncs legacy sidebarProjectsFirst to normalized sidebarSectionOrder on read (including corrupt stored values)', () => {
    const corruptProjectsFirst = makeState({
      sidebarProjectsFirst: false,
      // Corrupt array from PR #140 retest nit 5 (`bad6`).
      sidebarSectionOrder: ['projects', 'bots', 'office', 'office', 'zzz']
    })
    const readCorrupt = getPersistedUI(corruptProjectsFirst, corruptProjectsFirst.ui.activeView)
    expect(readCorrupt.sidebarSectionOrder).toEqual(['projects', 'bots', 'office'])
    expect(readCorrupt.sidebarProjectsFirst).toBe(true)

    const contradictoryBotsFirst = makeState({
      sidebarProjectsFirst: true,
      sidebarSectionOrder: ['bots', 'office', 'projects']
    })
    const readBotsFirst = getPersistedUI(
      contradictoryBotsFirst,
      contradictoryBotsFirst.ui.activeView
    )
    expect(readBotsFirst.sidebarSectionOrder).toEqual(['bots', 'office', 'projects'])
    expect(readBotsFirst.sidebarProjectsFirst).toBe(false)

    // Absent sidebarSectionOrder preserves legacy sidebarProjectsFirst untouched.
    const legacyOnly = makeState({
      sidebarProjectsFirst: true
    })
    delete legacyOnly.ui.sidebarSectionOrder
    const readLegacy = getPersistedUI(legacyOnly, legacyOnly.ui.activeView)
    expect(readLegacy.sidebarSectionOrder).toBeUndefined()
    expect(readLegacy.sidebarProjectsFirst).toBe(true)
  })

  it('keeps sidebarProjectsFirst consistent with normalized sidebarSectionOrder on unrelated UI updates', () => {
    const state = makeState({
      sidebarProjectsFirst: false,
      sidebarSectionOrder: ['projects', 'bots', 'office', 'zzz']
    })
    updatePersistedUI(
      {
        state,
        removeRetainedBlob: vi.fn(),
        setActiveView: () => false,
        getUI: () => getPersistedUI(state, state.ui.activeView),
        scheduleSave: vi.fn(),
        notifyUIChanged: vi.fn()
      },
      { showAgentModels: true }
    )
    expect(state.ui.sidebarSectionOrder).toEqual(['projects', 'bots', 'office'])
    expect(state.ui.sidebarProjectsFirst).toBe(true)
  })
})
