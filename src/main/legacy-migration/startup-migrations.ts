import { homedir } from 'node:os'
import { PRODUCT_VERSION } from '../../shared/loft-build'
import { CLI_COMMAND_LINKS_STEP_ID } from './cli-command-links-step'
import { HOME_STEPS, homeMigrationRoot, type HomeMigrationContext } from './home-folder-steps'
import { findLiveLegacyHolder, type LegacyHolderHooks } from './legacy-holders'
import { runLegacyMigrations, type MigrationRunOutcome } from './migration-runner'
import { PROFILE_STEPS, type ProfileMigrationContext } from './profile-file-steps'
import { DATABASE_STEP } from './database-steps'
import { JOURNAL_NAMES_STEP } from './journal-names-step'
import { BROWSER_PARTITION_STEP } from './browser-partition-steps'
import { EPHEMERAL_VM_VALUES_STEP } from './ephemeral-vm-values-step'
import { PLUGIN_TREE_HASH_STEP } from './plugin-tree-hash-steps'
import { PROPERTY_KEYS_STEP } from './property-keys-step'
import { CLI_COMMAND_NAMES_STEP } from './cli-command-names-step'
import { isLegacyServerDataRoot } from './server-data-root-names'

/** Files first: the database and partition steps find everything under its 1.8.0 name. */
const ALL_PROFILE_STEPS = [
  ...PROFILE_STEPS,
  PLUGIN_TREE_HASH_STEP,
  DATABASE_STEP,
  JOURNAL_NAMES_STEP,
  BROWSER_PARTITION_STEP,
  EPHEMERAL_VM_VALUES_STEP,
  PROPERTY_KEYS_STEP,
  CLI_COMMAND_NAMES_STEP
]

export type StartupMigrationCaller = 'desktop' | 'loftd' | 'cli'

export type StartupMigrationOptions = {
  userDataPath: string
  caller: StartupMigrationCaller
  /** Only the desktop app and hosts on the user's machine move `~/.orca` entries. */
  homeDir?: string | null
  holders?: LegacyHolderHooks
}

export type StartupMigrationResult = {
  home: MigrationRunOutcome | null
  profile: MigrationRunOutcome
  /** Set when continuing would corrupt data: stop and name the log. */
  blocking: { id: string; logPath: string } | null
}

/** Run once per process, before anything opens a store, starts a daemon or reads profile files. */
export function runStartupMigrations(options: StartupMigrationOptions): StartupMigrationResult {
  const homeDir =
    options.homeDir !== undefined
      ? options.homeDir
      : // A server verified on a 1.7.x root before a move must change nothing outside it.
        options.caller === 'loftd' && isLegacyServerDataRoot(options.userDataPath)
        ? null
        : homedir()
  const home = homeDir
    ? runLegacyMigrations<HomeMigrationContext>({
        root: homeMigrationRoot(homeDir),
        appVersion: PRODUCT_VERSION,
        // A deferred link step would retake the lock on every CLI call; the app and servers retry it.
        steps:
          options.caller === 'cli'
            ? HOME_STEPS.filter((step) => step.id !== CLI_COMMAND_LINKS_STEP_ID)
            : HOME_STEPS,
        context: { homeDir, profileRoot: options.userDataPath, holders: options.holders },
        caller: options.caller
      })
    : null
  // The desktop app and loftd hold the profile lock when they get here; the CLI does not, so it
  // leaves a profile a running app or server owns to that owner.
  const owner =
    options.caller === 'cli'
      ? findLiveLegacyHolder(options.userDataPath, { ...options.holders, anyGeneration: true })
      : null
  if (owner) {
    return { home, profile: emptyOutcome(), blocking: blockingOf(home) }
  }
  const profile = runLegacyMigrations<ProfileMigrationContext>({
    root: options.userDataPath,
    appVersion: PRODUCT_VERSION,
    steps: ALL_PROFILE_STEPS,
    context: { holders: options.holders },
    caller: options.caller
  })
  return { home, profile, blocking: blockingOf(home) ?? blockingOf(profile) }
}

function blockingOf(outcome: MigrationRunOutcome | null): StartupMigrationResult['blocking'] {
  return outcome?.blocking ? { id: outcome.blocking.id, logPath: outcome.blocking.logPath } : null
}

/** For callers without a dialog: logs and throws when a step blocks startup. */
export function runStartupMigrationsOrThrow(
  options: StartupMigrationOptions & { beforeThrow?: () => void }
): StartupMigrationResult {
  let result: StartupMigrationResult
  try {
    result = runStartupMigrations(options)
  } catch (error) {
    // The runner itself failed (for example a read-only profile): later starts retry.
    console.warn('[legacy-migration] could not run migrations:', error)
    return { home: null, profile: emptyOutcome(), blocking: null }
  }
  if (result.blocking) {
    options.beforeThrow?.()
    throw new Error(
      `Agent Loft could not finish moving its files to their 1.8.0 names (${result.blocking.id}). ` +
        `Nothing was deleted. Details are in ${result.blocking.logPath}.`
    )
  }
  return result
}

/** The desktop app's call: the error its startup dialog shows, or null to continue. */
export function runDesktopStartupMigrations(userDataPath: string): Error | null {
  try {
    runStartupMigrationsOrThrow({ userDataPath, caller: 'desktop' })
    return null
  } catch (error) {
    return error instanceof Error ? error : new Error(String(error))
  }
}

function emptyOutcome(): MigrationRunOutcome {
  return { locked: false, ran: [], deferred: [], failed: [], blocking: null }
}

const cliRuns = new Set<string>()

/** CLI commands that read profile files directly call this first; once per profile per process. */
export function runCliStartupMigrations(userDataPath: string): void {
  if (cliRuns.has(userDataPath)) {
    return
  }
  cliRuns.add(userDataPath)
  try {
    runStartupMigrationsOrThrow({ userDataPath, caller: 'cli' })
  } catch (error) {
    // The app shows the dialog on its next start; a command must still report its own result.
    console.warn(error instanceof Error ? error.message : String(error))
  }
}
