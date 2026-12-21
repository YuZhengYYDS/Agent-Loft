import type { ProjectSecretDeclaration } from '../project/project-config-types'

export type SetupRunPolicy = 'ask' | 'run-by-default' | 'skip-by-default'
export type SetupAgentStartupPolicy = 'start-immediately' | 'wait-for-setup'
export type HookCommandSourcePolicy = 'shared-only' | 'local-only' | 'run-both'

export type LoftProjectCommand = {
  name: string
  command: string
  description?: string
  port?: number
  icon?: string
}

export type LoftHooks = {
  scripts: {
    setup?: string // Runs after worktree is created
    initialize?: string // Runs on fresh checkout / cloud snapshot build
    refresh?: string // Runs when a cached checkout moves to a newer commit
    archive?: string // Runs before worktree is archived
  }
  setupAgentStartupPolicy?: SetupAgentStartupPolicy
  issueCommand?: string // Shared default command for linked GitHub issues
  defaultTabs?: LoftDefaultTabTemplate[] // Terminal tabs to create once for a new worktree
  commands?: LoftProjectCommand[] // Named on-demand project commands (test, lint, dev, etc.)
  secrets?: ProjectSecretDeclaration[] // Portable secret names only (never values or vault refs)
  environmentRecipes?: LoftVmRecipe[] // Project-scoped per-workspace environment recipes
  environmentRecipeDiagnostics?: LoftVmRecipeDiagnostic[] // Non-fatal validation issues from environmentRecipes
  worktree?: LoftWorktreeDefaults // Project-scoped defaults applied when a worktree is created
}

export type LoftWorktreeDefaults = {
  // Share large rebuildable directories such as node_modules across worktrees instead of copying installs.
  sharedDirectories?: string[]
  // Copy untracked files matching these relative paths/patterns (e.g. .env.local) into new worktrees.
  include?: string[]
}

export type LoftDefaultTabTemplate = {
  title?: string
  color?: string
  command?: string
}

export type EphemeralVmCheckoutMode = 'loft-worktree' | 'provisioned-root'

export type LoftVmRecipe = {
  id: string
  name: string
  create: string
  checkoutMode?: EphemeralVmCheckoutMode
  description?: string
  suspend?: string
  resume?: string
  destroy?: string
  destroyDisabled?: boolean
  // Per-mode wall-clock limits; agent-loft.yaml accepts one number for every mode or a per-mode map.
  timeoutSeconds?: LoftVmRecipeTimeoutSeconds
  // Opt-in allowlist of Agent Loft's environment variables the scripts receive (plus a safe base set).
  // Omitted means scripts inherit the full environment.
  passEnv?: string[]
}

export type LoftVmRecipeLifecycleMode = 'create' | 'suspend' | 'resume' | 'destroy'

export type LoftVmRecipeTimeoutSeconds = Partial<Record<LoftVmRecipeLifecycleMode, number>>

export type LoftVmRecipeDiagnostic = {
  index: number
  field?: string
  message: string
}

export type RepoHookSettings = {
  // Retain the old hook-UI mode so persisted state reads without migration.
  mode: 'auto' | 'override'
  setupRunPolicy?: SetupRunPolicy
  setupAgentStartupPolicy?: SetupAgentStartupPolicy
  commandSourcePolicy?: HookCommandSourcePolicy
  scripts: {
    setup: string
    archive: string
  }
}

export type PersistedTrustedLoftHookEntry = {
  contentHash: string
  approvedAt: number
  /** Earlier approvals, newest first, so switching between branches' scripts doesn't re-prompt. */
  previousContentHashes?: string[]
}

export type PersistedTrustedLoftHookRepo = {
  all?: {
    approvedAt: number
  }
  setup?: PersistedTrustedLoftHookEntry
  initialize?: PersistedTrustedLoftHookEntry
  refresh?: PersistedTrustedLoftHookEntry
  commands?: PersistedTrustedLoftHookEntry
  archive?: PersistedTrustedLoftHookEntry
  issueCommand?: PersistedTrustedLoftHookEntry
  vmRecipe?: PersistedTrustedLoftHookEntry
}

export type PersistedTrustedLoftHooks = Record<string, PersistedTrustedLoftHookRepo>
