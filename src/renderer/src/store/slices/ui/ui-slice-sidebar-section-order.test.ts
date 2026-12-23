// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { getDefaultUIState } from '../../../../../shared/loft-profiles/constants'
import { OFFICE_SECTION_GROUP_KEY } from '../../../../../shared/sidebar-list/sections/group-keys'
import { useAppStore } from '@/store'
import { hydrateBotSidebarState } from './ui-slice-bot-sidebar-hydration'

describe('sidebarSectionOrder and office-section hydration/persistence', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    useAppStore.setState(useAppStore.getInitialState(), true)
  })

  it('hydrates sidebarSectionOrder from legacy sidebarProjectsFirst when absent and prefers saved order', () => {
    const base = getDefaultUIState()
    expect(hydrateBotSidebarState(base, {}).sidebarSectionOrder).toEqual([
      'office',
      'bots',
      'projects'
    ])
    expect(
      hydrateBotSidebarState({ ...base, sidebarProjectsFirst: false }, {}).sidebarSectionOrder
    ).toEqual(['office', 'bots', 'projects'])
    expect(
      hydrateBotSidebarState({ ...base, sidebarProjectsFirst: true }, {}).sidebarSectionOrder
    ).toEqual(['office', 'projects', 'bots'])
    expect(
      hydrateBotSidebarState(
        {
          ...base,
          sidebarProjectsFirst: true,
          sidebarSectionOrder: ['bots', 'office', 'projects']
        },
        {}
      ).sidebarSectionOrder
    ).toEqual(['bots', 'office', 'projects'])
  })

  it('persists sidebarSectionOrder and legacy sidebarProjectsFirst mirror on update', () => {
    const uiSet = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('api', { ui: { set: uiSet } })

    useAppStore.getState().setSidebarSectionOrder(['projects', 'bots', 'office'])
    expect(useAppStore.getState().sidebarSectionOrder).toEqual(['projects', 'bots', 'office'])
    expect(uiSet).toHaveBeenCalledWith({
      sidebarSectionOrder: ['projects', 'bots', 'office'],
      sidebarProjectsFirst: true
    })
  })

  it('toggles and retains the office-section fold key in collapsedGroups', () => {
    const uiSet = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('api', { ui: { set: uiSet } })

    expect(useAppStore.getState().collapsedGroups.has(OFFICE_SECTION_GROUP_KEY)).toBe(false)
    useAppStore.getState().toggleCollapsedGroup(OFFICE_SECTION_GROUP_KEY)
    expect(useAppStore.getState().collapsedGroups.has(OFFICE_SECTION_GROUP_KEY)).toBe(true)

    const hydrated = hydrateBotSidebarState(
      { ...getDefaultUIState(), collapsedGroups: [OFFICE_SECTION_GROUP_KEY] },
      {}
    )
    expect(hydrated.sidebarSectionOrder).toEqual(['office', 'bots', 'projects'])
  })
})
