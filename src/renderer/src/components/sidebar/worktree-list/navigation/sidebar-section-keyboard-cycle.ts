import type { ExecutionHostId } from '../../../../../../shared/execution-host/execution-host'
import {
  DEFAULT_SIDEBAR_SECTION_ORDER,
  type SidebarSectionOrder
} from '../../../../../../shared/sidebar-list/sections/sidebar-section-order'
import { composeWorktreeHostIdentity } from '../../../../../../shared/worktree/host-qualified-identity'
import type { BotsKeyboardCycleEntry } from './bots-keyboard-cycle-entries'
import {
  getCyclableRowIdentity,
  getCyclableSidebarTargets,
  resolveCycleAnchorExecutionHostId,
  resolveCycleAnchorWorktreeId,
  resolveCycledSidebarTarget,
  type resolveCycledWorkspaceRow,
  resolveCycledWorktreeId
} from './worktree-keyboard-cycle'
import type { RenderedWorkspaceRow } from './worktree-sidebar-row-preference'

/** Where one Previous/Next workspace step lands: a Projects row, a popped-out project marker, a Bots row, or the Office row. */
export type SidebarCycleStop =
  | { section: 'projects'; row: RenderedWorkspaceRow }
  | { section: 'project-window'; windowKey: string; key: string }
  | { section: 'bots'; entry: BotsKeyboardCycleEntry }
  | { section: 'office'; entry: BotsKeyboardCycleEntry }

type CycleCandidate = { identity: string; worktreeId: string; stop: SidebarCycleStop }

/**
 * One keyboard step over all sidebar sections in screen order, wrapping at either end. Office and Bots
 * list their rows outside the Projects list, so a cycle over Projects alone could leave them but never
 * come back. An active workspace outside the cycle, such as a bot worker, enters at the first stop
 * going down or the last going up. History supplies an anchor when no workspace is active.
 */
export function resolveCycledSidebarStop(
  args: Parameters<typeof resolveCycledWorkspaceRow>[0] & {
    botsEntries: readonly BotsKeyboardCycleEntry[]
    officeEntries?: readonly BotsKeyboardCycleEntry[]
    /** Screen order of the three top-level sidebar sections. */
    sectionOrder?: SidebarSectionOrder
    /** Folded Projects hides its rows, so only Office/Bots remain in the cycle. */
    projectsShown: boolean
    /** Host identities stepped over, as a row that failed to open; the step lands past them. */
    skipIdentities?: ReadonlySet<string>
  }
): SidebarCycleStop | null {
  const officeEntries = args.officeEntries ?? []
  const sectionOrder = args.sectionOrder ?? DEFAULT_SIDEBAR_SECTION_ORDER
  if (
    args.projectsShown &&
    args.botsEntries.length === 0 &&
    officeEntries.length === 0 &&
    !args.skipIdentities?.size
  ) {
    const target = resolveCycledSidebarTarget(args)
    if (!target) {
      return null
    }
    return target.kind === 'project-window'
      ? { section: 'project-window', windowKey: target.windowKey, key: target.key }
      : { section: 'projects', row: target.row }
  }
  const projectCandidates: CycleCandidate[] = args.projectsShown
    ? getCyclableSidebarTargets(args.rows, args.pinnedDisplayPolicy).map((target) =>
        target.kind === 'project-window'
          ? {
              identity: target.key,
              worktreeId: '',
              stop: { section: 'project-window', windowKey: target.windowKey, key: target.key }
            }
          : {
              identity: getCyclableRowIdentity(target.row),
              worktreeId: target.row.worktree.id,
              stop: { section: 'projects', row: target.row }
            }
      )
    : []
  const botCandidates: CycleCandidate[] = args.botsEntries.map((entry) => {
    const stop: SidebarCycleStop = { section: 'bots', entry }
    return { identity: getSidebarCycleStopIdentity(stop), worktreeId: entry.worktreeId, stop }
  })
  const officeCandidates: CycleCandidate[] = officeEntries.map((entry) => {
    const stop: SidebarCycleStop = { section: 'office', entry }
    return { identity: getSidebarCycleStopIdentity(stop), worktreeId: entry.worktreeId, stop }
  })
  const candidatesBySection = {
    office: officeCandidates,
    bots: botCandidates,
    projects: projectCandidates
  }
  const candidates: CycleCandidate[] = []
  const seen = new Set<string>()
  // One stop per workspace: a home listed in multiple sections would otherwise trap the cycle between copies.
  for (const section of sectionOrder) {
    for (const candidate of candidatesBySection[section]) {
      if (!seen.has(candidate.identity)) {
        seen.add(candidate.identity)
        candidates.push(candidate)
      }
    }
  }
  const anchorWorktreeId = resolveCycleAnchorWorktreeId({
    activeWorktreeId: args.activeWorktreeId,
    navHistory: args.navHistory,
    navHistoryIndex: args.navHistoryIndex,
    worktreeIds: candidates
      .map((candidate) => candidate.worktreeId)
      .filter((worktreeId) => worktreeId.length > 0)
  })
  const anchorHostId = resolveCycleAnchorExecutionHostId({
    anchorWorktreeId,
    activeWorktreeId: args.activeWorktreeId,
    activeWorkspaceExecutionHostId: args.activeWorkspaceExecutionHostId,
    lastActiveWorkspace: args.lastActiveWorkspace
  })
  const activeIdentity =
    anchorWorktreeId === null
      ? null
      : anchorHostId
        ? composeWorktreeHostIdentity(anchorHostId, anchorWorktreeId)
        : (candidates.find((candidate) => candidate.worktreeId === anchorWorktreeId)?.identity ??
          null)
  const identities = candidates.map((candidate) => candidate.identity)
  let nextIdentity = activeIdentity
  // A skipped row keeps its place, so a step from it still moves on from where it sits.
  for (let tries = 0; tries < identities.length; tries += 1) {
    nextIdentity = resolveCycledWorktreeId({
      worktreeIds: identities,
      activeWorktreeId: nextIdentity,
      direction: args.direction
    })
    if (nextIdentity === null) {
      return null
    }
    if (!args.skipIdentities?.has(nextIdentity)) {
      return candidates.find((candidate) => candidate.identity === nextIdentity)?.stop ?? null
    }
  }
  return null
}

/** A stop's host identity, as `skipIdentities` names it. */
export function getSidebarCycleStopIdentity(stop: SidebarCycleStop): string {
  if (stop.section === 'bots' || stop.section === 'office') {
    return composeWorktreeHostIdentity(stop.entry.executionHostId, stop.entry.worktreeId)
  }
  if (stop.section === 'project-window') {
    return stop.key
  }
  return getCyclableRowIdentity(stop.row)
}

/** Where a step starts, host-qualified: the same id on two computers is two workspaces. */
export type SidebarCycleOrigin = {
  worktreeId: string | null
  executionHostId: ExecutionHostId | null
}

export function shouldDropSidebarKeyboardPreview(args: {
  hasTarget: boolean
  isRepeat: boolean
}): boolean {
  return !args.hasTarget || !args.isRepeat
}

/** A hold's preview stands only while the workspace it started from is still in front: another
 *  input opening anything else mid-hold, the same id on another computer included, voids it, so
 *  the hold's commit can't take that choice back. */
export function isSidebarCycleOriginCurrent(
  from: SidebarCycleOrigin,
  now: SidebarCycleOrigin
): boolean {
  return from.worktreeId === now.worktreeId && from.executionHostId === now.executionHostId
}
