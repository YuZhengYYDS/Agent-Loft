import { homedir } from 'node:os'
import type { GlobalSettings } from '../../../shared/settings/global-settings-types'
import { expandLeadingHomePath } from '../../filesystem/home-path-expansion'
import { normalizeWorkspaceDirInput } from '../../../shared/worktree/paths/workspace-dir-input'

/** A raw ~ or padded absolute path resolves inside each repo (#34944, STA-14308); normalize at the store boundary. */
export function normalizeWorkspaceDirSetting(
  settings: Partial<GlobalSettings>
): Partial<GlobalSettings> {
  return typeof settings.workspaceDir === 'string'
    ? {
        ...settings,
        workspaceDir: expandLeadingHomePath(
          normalizeWorkspaceDirInput(settings.workspaceDir, process.platform === 'win32'),
          homedir()
        )
      }
    : settings
}
