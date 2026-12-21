import { join } from 'node:path'
import {
  LEGACY_DOT_DIR,
  LEGACY_SKILL_BACKUPS_FOLDER,
  LEGACY_SKILL_DIGESTS_FOLDER
} from '../../shared/legacy/orca-persisted-names'
import { LOFT_DOT_DIR, LOFT_HOME_NAMES } from '../../shared/loft-persisted-names'
import { findLiveLegacyHolder, type LegacyHolderHooks } from './legacy-holders'
import { moveLegacyPath } from './legacy-moves'
import { moveCodexHomeBookkeeping } from './codex-home-steps'
import { moveAgentHooksFolder } from './agent-hooks-folder-step'
import { CLI_COMMAND_LINKS_STEP_ID, removeLegacyCommandLinks } from './cli-command-links-step'
import type { MigrationStep, MigrationStepContext, MigrationStepResult } from './migration-runner'

export type HomeMigrationContext = MigrationStepContext & {
  homeDir: string
  /** The profile being started: a 1.7.x app still using it may still write these folders. */
  profileRoot?: string
  holders?: LegacyHolderHooks
}

/** The folder whose record and lock the home steps use. */
export function homeMigrationRoot(homeDir: string): string {
  return join(homeDir, LOFT_DOT_DIR)
}

/**
 * What the desktop app keeps in `~/.orca`. The rest of that folder is a host server's data root
 * (headless serve, SSH and WSL hosts) and moves with it.
 */
export const HOME_DOT_DIR_ENTRIES = [
  LOFT_HOME_NAMES.hostSettings,
  LOFT_HOME_NAMES.claudeThemeSync
] as const

function moveEntries(
  context: HomeMigrationContext,
  fromDir: string,
  toDir: string,
  entries: readonly string[]
): MigrationStepResult {
  const failures: unknown[] = []
  for (const entry of entries) {
    try {
      moveLegacyPath(join(fromDir, entry), join(toDir, entry), { log: context.log })
    } catch (error) {
      failures.push(error)
      context.log(`could not move ${join(fromDir, entry)}: ${String(error)}`)
    }
  }
  if (failures.length > 0) {
    throw new AggregateError(failures, `${failures.length} entries of ${fromDir} were not moved`)
  }
  return { status: 'done' }
}

/** Deferred while a 1.7.x process serves from ~/.orca or still uses the profile being started. */
function legacyHomeUserDeferral(context: HomeMigrationContext): MigrationStepResult | null {
  for (const root of [join(context.homeDir, LEGACY_DOT_DIR), context.profileRoot]) {
    const holder = root ? findLiveLegacyHolder(root, context.holders) : null
    if (holder) {
      return {
        status: 'deferred',
        reason: `Agent Loft 1.7.x (pid ${holder.pid}) still uses ${root}`
      }
    }
  }
  return null
}

function moveDotDirEntries(context: HomeMigrationContext): MigrationStepResult {
  const legacyDir = join(context.homeDir, LEGACY_DOT_DIR)
  return moveEntries(context, legacyDir, homeMigrationRoot(context.homeDir), HOME_DOT_DIR_ENTRIES)
}

function moveSkillFolders(context: HomeMigrationContext): MigrationStepResult {
  const agents = join(context.homeDir, '.agents')
  const failures: unknown[] = []
  for (const [legacy, current] of [
    [LEGACY_SKILL_DIGESTS_FOLDER, LOFT_HOME_NAMES.skillDigests],
    [LEGACY_SKILL_BACKUPS_FOLDER, LOFT_HOME_NAMES.skillBackups]
  ] as const) {
    try {
      moveLegacyPath(join(agents, legacy), join(agents, current), { log: context.log })
    } catch (error) {
      failures.push(error)
      context.log(`could not move ${join(agents, legacy)}: ${String(error)}`)
    }
  }
  if (failures.length > 0) {
    throw new AggregateError(failures, 'skill folders were not moved')
  }
  return { status: 'done' }
}

const STEPS: readonly MigrationStep<HomeMigrationContext>[] = [
  { id: '1.8.0/home-dot-folder', run: moveDotDirEntries },
  { id: '1.8.0/home-skill-folders', run: moveSkillFolders },
  {
    id: '1.8.0/codex-system-home-files',
    run: (context) => moveCodexHomeBookkeeping([join(context.homeDir, '.codex')])
  },
  { id: '1.8.0/agent-hooks-folder', run: (context) => moveAgentHooksFolder(context) },
  { id: CLI_COMMAND_LINKS_STEP_ID, run: (context) => removeLegacyCommandLinks(context) }
]

export const HOME_STEPS: readonly MigrationStep<HomeMigrationContext>[] = STEPS.map((step) => ({
  ...step,
  run: (context: HomeMigrationContext) => legacyHomeUserDeferral(context) ?? step.run(context)
}))
