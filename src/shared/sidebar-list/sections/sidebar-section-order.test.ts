import { describe, expect, it } from 'vitest'
import {
  DEFAULT_SIDEBAR_SECTION_ORDER,
  isSidebarProjectsBeforeBots,
  migrateSidebarSectionOrder,
  normalizeSidebarSectionOrder,
  reorderSidebarSections,
  resolveSidebarSectionDragId
} from './sidebar-section-order'

describe('sidebar-section-order migration and normalization', () => {
  it('migrates absent sidebarSectionOrder from legacy sidebarProjectsFirst with Office first', () => {
    expect(migrateSidebarSectionOrder(undefined)).toEqual(['office', 'bots', 'projects'])
    expect(migrateSidebarSectionOrder(false)).toEqual(['office', 'bots', 'projects'])
    expect(migrateSidebarSectionOrder(true)).toEqual(['office', 'projects', 'bots'])

    expect(normalizeSidebarSectionOrder(undefined, undefined)).toEqual([
      'office',
      'bots',
      'projects'
    ])
    expect(normalizeSidebarSectionOrder(undefined, false)).toEqual(['office', 'bots', 'projects'])
    expect(normalizeSidebarSectionOrder(undefined, true)).toEqual(['office', 'projects', 'bots'])
  })

  it('prefers saved sidebarSectionOrder over legacy sidebarProjectsFirst', () => {
    expect(normalizeSidebarSectionOrder(['projects', 'bots', 'office'], false)).toEqual([
      'projects',
      'bots',
      'office'
    ])
    expect(normalizeSidebarSectionOrder(['bots', 'office', 'projects'], true)).toEqual([
      'bots',
      'office',
      'projects'
    ])
    expect(normalizeSidebarSectionOrder(['bots', 'projects', 'office'], true)).toEqual([
      'bots',
      'projects',
      'office'
    ])
  })

  it('recovers invalid, duplicate, partial, or non-array orders cleanly', () => {
    expect(normalizeSidebarSectionOrder([], false)).toEqual(['office', 'bots', 'projects'])
    expect(normalizeSidebarSectionOrder([], true)).toEqual(['office', 'projects', 'bots'])
    expect(normalizeSidebarSectionOrder('projects', true)).toEqual(['office', 'projects', 'bots'])
    expect(normalizeSidebarSectionOrder(['unknown', 42], true)).toEqual([
      'office',
      'projects',
      'bots'
    ])
    expect(normalizeSidebarSectionOrder(['projects', 'projects'], false)).toEqual([
      'projects',
      'office',
      'bots'
    ])
    expect(normalizeSidebarSectionOrder(['bots', 'unknown', 'office'], true)).toEqual([
      'bots',
      'office',
      'projects'
    ])
  })
})

describe('three-way sidebar section drag reorder', () => {
  it('reorders all three sections cleanly across every drag gesture', () => {
    expect(reorderSidebarSections(DEFAULT_SIDEBAR_SECTION_ORDER, 'office', 'bots')).toEqual([
      'bots',
      'office',
      'projects'
    ])
    expect(reorderSidebarSections(DEFAULT_SIDEBAR_SECTION_ORDER, 'office', 'projects')).toEqual([
      'bots',
      'projects',
      'office'
    ])
    expect(reorderSidebarSections(DEFAULT_SIDEBAR_SECTION_ORDER, 'projects', 'office')).toEqual([
      'projects',
      'office',
      'bots'
    ])
    expect(reorderSidebarSections(DEFAULT_SIDEBAR_SECTION_ORDER, 'projects', 'bots')).toEqual([
      'office',
      'projects',
      'bots'
    ])
    expect(reorderSidebarSections(['projects', 'office', 'bots'], 'bots', 'office')).toEqual([
      'projects',
      'bots',
      'office'
    ])
  })

  it('maps the workspaces header sectionId to projects and ignores no-op/unknown drags', () => {
    expect(resolveSidebarSectionDragId('workspaces')).toBe('projects')
    expect(reorderSidebarSections(DEFAULT_SIDEBAR_SECTION_ORDER, 'workspaces', 'office')).toEqual([
      'projects',
      'office',
      'bots'
    ])
    expect(reorderSidebarSections(DEFAULT_SIDEBAR_SECTION_ORDER, 'office', 'workspaces')).toEqual([
      'bots',
      'projects',
      'office'
    ])
    expect(reorderSidebarSections(DEFAULT_SIDEBAR_SECTION_ORDER, 'bots', 'bots')).toBe(
      DEFAULT_SIDEBAR_SECTION_ORDER
    )
    expect(reorderSidebarSections(DEFAULT_SIDEBAR_SECTION_ORDER, 'activity', 'bots')).toBe(
      DEFAULT_SIDEBAR_SECTION_ORDER
    )
  })

  it('reports Projects-before-Bots accurately across all 6 permutations', () => {
    expect(isSidebarProjectsBeforeBots(['office', 'bots', 'projects'])).toBe(false)
    expect(isSidebarProjectsBeforeBots(['bots', 'office', 'projects'])).toBe(false)
    expect(isSidebarProjectsBeforeBots(['bots', 'projects', 'office'])).toBe(false)
    expect(isSidebarProjectsBeforeBots(['office', 'projects', 'bots'])).toBe(true)
    expect(isSidebarProjectsBeforeBots(['projects', 'office', 'bots'])).toBe(true)
    expect(isSidebarProjectsBeforeBots(['projects', 'bots', 'office'])).toBe(true)
  })
})
