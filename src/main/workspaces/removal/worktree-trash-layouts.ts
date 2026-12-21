import { homedir } from 'node:os'
import { isAbsolute, parse, resolve } from 'node:path'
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
  const seen = new Set([settings.workspaceDir])
  const previous = (settings.workspaceDirHistory ?? [])
    .filter((layout) => {
      const usable = isLocalAbsoluteDir(layout.path) && !seen.has(layout.path)
      seen.add(layout.path)
      return usable
    })
    .map((layout) => ({ workspaceDir: layout.path, nestWorkspaces: layout.nestWorkspaces }))
  return repos.flatMap((repo) => [settings, ...previous].map((layout) => ({ repo, layout })))
}

// History is user-editable state: never sweep a broad, relative or remote folder from it.
function isLocalAbsoluteDir(path: string): boolean {
  if (!path || path.startsWith('~') || path.startsWith('\\\\') || path.startsWith('//')) {
    return false
  }
  if (!isAbsolute(path)) {
    return false
  }
  const resolved = resolve(path)
  return resolved !== parse(resolved).root && resolved !== resolve(homedir())
}
