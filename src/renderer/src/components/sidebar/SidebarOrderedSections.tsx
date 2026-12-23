import React from 'react'
import { lazyWithRetry } from '@/app-shell/startup/lazy-with-retry'
import {
  isSidebarProjectsBeforeBots,
  type SidebarSectionOrder
} from '../../../../shared/sidebar-list/sections/sidebar-section-order'
import { SidebarBotsSplit } from './SidebarBotsSplit'

const SidebarBotsSection = lazyWithRetry(() =>
  import('@/components/bots/SidebarBotsSection').then((module) => ({
    default: module.SidebarBotsSection
  }))
)

const SidebarOfficeSection = lazyWithRetry(() =>
  import('@/components/office/SidebarOfficeSection').then((module) => ({
    default: module.SidebarOfficeSection
  }))
)

/** Renders the top-level Office, Bots, and Projects sidebar sections in their persisted 3-section order. */
export function SidebarOrderedSections({
  botsShown,
  projectsCollapsed,
  sectionOrder,
  onOpenBotOrOffice,
  projectsSection
}: {
  botsShown: boolean
  projectsCollapsed: boolean
  sectionOrder: SidebarSectionOrder
  onOpenBotOrOffice: () => void
  projectsSection: React.ReactNode
}): React.JSX.Element {
  if (!botsShown) {
    return <>{projectsSection}</>
  }
  const projectsFirst = isSidebarProjectsBeforeBots(sectionOrder)
  const officeBeforeProjects = sectionOrder.indexOf('office') < sectionOrder.indexOf('projects')
  const sectionById = {
    office: (
      <React.Suspense key="office" fallback={null}>
        <SidebarOfficeSection
          onOpenOffice={onOpenBotOrOffice}
          reorderable
          beforeProjects={officeBeforeProjects}
        />
      </React.Suspense>
    ),
    bots: (
      <SidebarBotsSplit
        key="bots"
        projectsCollapsed={projectsCollapsed}
        projectsFirst={projectsFirst}
      >
        <React.Suspense fallback={null}>
          <SidebarBotsSection onOpenBot={onOpenBotOrOffice} reorderable />
        </React.Suspense>
      </SidebarBotsSplit>
    ),
    projects: projectsSection
  }
  return <>{sectionOrder.map((id) => sectionById[id])}</>
}
