import type {
  OrcaHooks,
  RepoHookSettings,
  SetupRunPolicy
} from '../../workspace-setup/loft-yaml-hook-types'
import type { SetupConfig } from '../../workspace-setup/hooks/loft-hook-setup-config'
export type GroupHookCheckResult = {
  status?: 'ok' | 'error'
  hasHooks: boolean
  hooks: OrcaHooks | null
  mayNeedUpdate: boolean
  /** agent-loft.yaml is missing but an orca.yaml, which is no longer read, exists. */
  unreadOrcaYaml?: true
  unavailable?: 'wsl-distro-stopped' | 'wsl-distro-unverifiable'
  hookSettings?: RepoHookSettings
  setupRunPolicy: SetupRunPolicy
  setupConfig: SetupConfig | null
}
