// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { useAppStore } from '@/store'
import { makeWorktree } from '@/store/slices/worktrees/worktree.test-fixture'
import { getDefaultSettings } from '../../../../../../shared/loft-profiles/constants'
import type { ExecutionHostId } from '../../../../../../shared/execution-host/execution-host'
import type { HostSectionRow } from '../../../../../../shared/sidebar-list/hosts/host-section-rows'
import type { SidebarSectionOrder } from '../../../../../../shared/sidebar-list/sections/sidebar-section-order'
import {
  clearBotsKeyboardCycleEntries,
  publishBotsKeyboardCycleEntries,
  type BotsKeyboardCycleEntry
} from './bots-keyboard-cycle-entries'
import {
  clearOfficeKeyboardCycleEntries,
  publishOfficeKeyboardCycleEntries
} from './office-keyboard-cycle-entries'
import { stepSidebarWorkspace } from './sidebar-shortcut-step'

const LOCAL: ExecutionHostId = 'local'
const BOTS_OWNER = Symbol('test-bots')
const OFFICE_OWNER = Symbol('test-office')

function projectRow(id: string): HostSectionRow {
  return {
    type: 'item',
    rowKey: `row:${id}`,
    sectionKey: 'repo-1',
    worktree: makeWorktree({ id, repoId: 'repo-1' }),
    repo: undefined,
    depth: 0,
    groupDepth: 0,
    isLastLineageChild: false,
    lineageChildCount: 0
  }
}

function entry(worktreeId: string): BotsKeyboardCycleEntry {
  return {
    entryKey: `${LOCAL}/${worktreeId}`,
    worktreeId,
    executionHostId: LOCAL,
    open: () => true
  }
}

function walkStep(
  order: SidebarSectionOrder,
  rows: readonly HostSectionRow[],
  start: string,
  withBots = true
): string[] {
  useAppStore.setState({ sidebarSectionOrder: order })
  const visited: string[] = []
  let active = start
  for (let i = 0; i < 10; i += 1) {
    const target = stepSidebarWorkspace({
      rows,
      pinnedDisplayPolicy: 'single-location',
      activeWorktreeId: active,
      activeWorkspaceExecutionHostId: LOCAL,
      lastActiveWorkspace: null,
      navHistory: [],
      navHistoryIndex: -1,
      direction: 'down',
      withBots
    })
    if (!target) {
      break
    }
    active = target.worktreeId
    visited.push(active)
    if (active === start) {
      break
    }
  }
  return visited
}

describe('stepSidebarWorkspace across three-section orders', () => {
  const rows = [projectRow('p1'), projectRow('p2')]

  beforeEach(() => {
    useAppStore.setState({
      settings: getDefaultSettings('/fixture'),
      collapsedGroups: new Set()
    })
    publishOfficeKeyboardCycleEntries(OFFICE_OWNER, () => [entry('folder:office')])
    publishBotsKeyboardCycleEntries(BOTS_OWNER, () => [entry('folder:b1'), entry('folder:b2')])
  })

  afterEach(() => {
    clearOfficeKeyboardCycleEntries(OFFICE_OWNER)
    clearBotsKeyboardCycleEntries(BOTS_OWNER)
    useAppStore.setState(useAppStore.getInitialState(), true)
  })

  it('steps through Office, Bots, and Projects in screen order for every section arrangement', () => {
    expect(walkStep(['office', 'bots', 'projects'], rows, 'folder:office')).toEqual([
      'folder:b1',
      'folder:b2',
      'p1',
      'p2',
      'folder:office'
    ])
    expect(walkStep(['bots', 'office', 'projects'], rows, 'folder:b1')).toEqual([
      'folder:b2',
      'folder:office',
      'p1',
      'p2',
      'folder:b1'
    ])
    expect(walkStep(['projects', 'bots', 'office'], rows, 'p1')).toEqual([
      'p2',
      'folder:b1',
      'folder:b2',
      'folder:office',
      'p1'
    ])
    expect(walkStep(['office', 'projects', 'bots'], rows, 'folder:office')).toEqual([
      'p1',
      'p2',
      'folder:b1',
      'folder:b2',
      'folder:office'
    ])
  })

  it('stays inside Projects when withBots is false', () => {
    expect(walkStep(['office', 'bots', 'projects'], rows, 'p1', false)).toEqual(['p2', 'p1'])
  })
})
