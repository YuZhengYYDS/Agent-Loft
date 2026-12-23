export const SIDEBAR_SECTION_IDS = ['office', 'bots', 'projects'] as const

export type SidebarSectionId = (typeof SIDEBAR_SECTION_IDS)[number]

export type SidebarSectionOrder = readonly [SidebarSectionId, SidebarSectionId, SidebarSectionId]

export const DEFAULT_SIDEBAR_SECTION_ORDER: SidebarSectionOrder = ['office', 'bots', 'projects']

export function isSidebarSectionId(value: unknown): value is SidebarSectionId {
  return value === 'office' || value === 'bots' || value === 'projects'
}

/** Derives the initial 3-section order from the legacy `sidebarProjectsFirst` boolean (Office first). */
export function migrateSidebarSectionOrder(projectsFirst?: boolean): SidebarSectionOrder {
  return projectsFirst === true ? ['office', 'projects', 'bots'] : ['office', 'bots', 'projects']
}

/**
 * Normalizes a persisted `sidebarSectionOrder`. When absent or containing no valid section ids,
 * migrates from the legacy `sidebarProjectsFirst` boolean; partial/duplicate arrays recover the
 * missing sections from that fallback.
 */
export function normalizeSidebarSectionOrder(
  value: unknown,
  legacyProjectsFirst?: boolean
): SidebarSectionOrder {
  const fallback = migrateSidebarSectionOrder(legacyProjectsFirst)
  if (!Array.isArray(value) || value.length === 0) {
    return fallback
  }
  const seen = new Set<SidebarSectionId>()
  const ordered: SidebarSectionId[] = []
  for (const item of value) {
    if (isSidebarSectionId(item) && !seen.has(item)) {
      seen.add(item)
      ordered.push(item)
    }
  }
  if (ordered.length === 0) {
    return fallback
  }
  for (const section of fallback) {
    if (!seen.has(section)) {
      seen.add(section)
      ordered.push(section)
    }
  }
  return [ordered[0]!, ordered[1]!, ordered[2]!]
}

/** Whether Projects sits before Bots in the sidebar order (controls the Bots/Projects seam and legacy mirror). */
export function isSidebarProjectsBeforeBots(order: readonly SidebarSectionId[]): boolean {
  return order.indexOf('projects') < order.indexOf('bots')
}

/** Maps draggable section header ids (`workspaces` aliases `projects`) to a canonical section id. */
export function resolveSidebarSectionDragId(id: unknown): SidebarSectionId | null {
  if (id === 'workspaces') {
    return 'projects'
  }
  return isSidebarSectionId(id) ? id : null
}

/** Moves `activeId` to `overId`'s position in the 3-section order; returns `order` unchanged on no-op. */
export function reorderSidebarSections(
  order: SidebarSectionOrder,
  activeId: unknown,
  overId: unknown
): SidebarSectionOrder {
  const fromId = resolveSidebarSectionDragId(activeId)
  const toId = resolveSidebarSectionDragId(overId)
  if (!fromId || !toId || fromId === toId) {
    return order
  }
  const fromIndex = order.indexOf(fromId)
  const toIndex = order.indexOf(toId)
  if (fromIndex === -1 || toIndex === -1 || fromIndex === toIndex) {
    return order
  }
  const next = [...order]
  const [moved] = next.splice(fromIndex, 1)
  next.splice(toIndex, 0, moved!)
  return [next[0]!, next[1]!, next[2]!]
}
