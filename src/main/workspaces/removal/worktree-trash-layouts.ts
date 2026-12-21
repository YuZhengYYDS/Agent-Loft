import type { GlobalSettings } from '../../../shared/settings/global-settings-types'
import type { Repo } from '../../../shared/repository/repo-types'

export type TrashSweepSettings = Pick<
  GlobalSettings,
  'workspaceDir' | 'nestWorkspaces' | 'workspaceDirHistory'
>

/** Each repo with the current workspace dir and the previous ones, which keep their legacy trash after the default changes. */
export function trashSweepTargets(
  repos: readonly Repo[],
  settings: TrashSweepSettings
): { repo: Repo; layout: Pick<GlobalSettings, 'workspaceDir' | 'nestWorkspaces'> }[] {
  const previous = (settings.workspaceDirHistory ?? []).map((layout) => ({
    workspaceDir: layout.path,
    nestWorkspaces: layout.nestWorkspaces
  }))
  return repos.flatMap((repo) => [settings, ...previous].map((layout) => ({ repo, layout })))
}
