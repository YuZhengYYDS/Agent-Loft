import {
  selectWorktreesByRepo,
  selectFolderWorkspaces
} from '@/store/workspaces/catalog/workspace-record-fields'
import type { AppState } from '@/store/types'
import { getIndexedWorktreeMap } from '@/store/slices/worktrees/listing/worktree-catalog-index'
import { makePaneKey } from '../../../../../../shared/workspace-layout/stable-pane-id'
import { parseWorkspaceKey } from '../../../../../../shared/workspace/identity/workspace-scope'

export function getWorkspacePath(state: AppState, worktreeId: string): string | null {
  const parsed = parseWorkspaceKey(worktreeId)
  return parsed?.type === 'folder'
    ? (selectFolderWorkspaces(state).find((workspace) => workspace.id === parsed.folderWorkspaceId)
        ?.folderPath ?? null)
    : (getIndexedWorktreeMap(selectWorktreesByRepo(state)).get(worktreeId)?.path ?? null)
}

export function buildPaneIdentityEnv(
  state: AppState,
  worktreeId: string,
  tabId: string,
  leafId: string
): Record<string, string> {
  const parsed = parseWorkspaceKey(worktreeId)
  const folderWorkspace =
    parsed?.type === 'folder'
      ? selectFolderWorkspaces(state).find((workspace) => workspace.id === parsed.folderWorkspaceId)
      : null
  return {
    AGENT_LOFT_WORKSPACE_ID: worktreeId,
    ORCA_WORKSPACE_ID: worktreeId,
    ...(folderWorkspace
      ? {
          AGENT_LOFT_PROJECT_GROUP_ID: folderWorkspace.projectGroupId,
          ORCA_PROJECT_GROUP_ID: folderWorkspace.projectGroupId,
          AGENT_LOFT_WORKSPACE_ROOT: folderWorkspace.folderPath,
          ORCA_WORKSPACE_ROOT: folderWorkspace.folderPath
        }
      : {}),
    AGENT_LOFT_PANE_KEY: makePaneKey(tabId, leafId),
    ORCA_PANE_KEY: makePaneKey(tabId, leafId),
    AGENT_LOFT_TAB_ID: tabId,
    ORCA_TAB_ID: tabId,
    AGENT_LOFT_WORKTREE_ID: worktreeId,
    ORCA_WORKTREE_ID: worktreeId
  }
}
