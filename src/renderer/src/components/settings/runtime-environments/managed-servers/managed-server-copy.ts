import {
  LOFTD_UPDATE_CHATS_RUNNING_CODE,
  LOFTD_UPDATE_CHATS_UNCOUNTED_CODE,
  type LoftdManagedPendingMigrationRow,
  type LoftdManagedRuntimeStatus
} from '../../../../../../shared/remote-runtime/loftd-lifecycle/loftd-managed-runtime'
import { countLoftdTerminals } from '../../../../../../shared/remote-runtime/loftd-lifecycle/loftd-terminal-census'
import type { LoftdMigrationBlocker } from '../../../../../../shared/loftd-migration/loftd-migration-preflight'
import { translate } from '@/i18n/i18n'
import type { Translate } from '@/i18n/use-translate'
import {
  LOFTD_HOST_NEWER_DEFERRAL_CODE,
  LOFTD_UPDATE_WSL_MOVE_RUNNING_CODE
} from '../../../../../../shared/remote-runtime/wsl-hosts/wsl-host-types'
import { dependencyKindLabel } from './managed-server-dependency-kinds'

export function migrationPhaseLabel(
  phase: LoftdManagedPendingMigrationRow['phase'],
  t: Translate = translate
): string {
  switch (phase) {
    case 'source-fenced':
      return t('auto.components.settings.managedServers.phase.fenced', 'Host locked')
    case 'destination-staged':
      return t('auto.components.settings.managedServers.phase.staged', 'Copy staged')
    case 'destination-committed':
      return t('auto.components.settings.managedServers.phase.committed', 'Copy committed')
    case 'source-retired':
      return t('auto.components.settings.managedServers.phase.retired', 'Finished')
  }
}

export function recoveryLabel(
  recovery: NonNullable<LoftdManagedRuntimeStatus['recovery']>,
  t: Translate = translate
): string {
  switch (recovery.operation) {
    case 'activate':
      return t(
        'auto.components.settings.managedServers.recovery.activate',
        'An update was interrupted'
      )
    case 'rollback':
      return t(
        'auto.components.settings.managedServers.recovery.rollback',
        'A rollback was interrupted'
      )
    case 'decommission':
      return t(
        'auto.components.settings.managedServers.recovery.decommission',
        'A stop was interrupted'
      )
  }
}

/** `null` counts are unknown, never zero: the server did not answer. */
export function terminalCensusLabel(
  terminals: LoftdManagedRuntimeStatus['terminals'],
  t: Translate = translate
): string {
  const count = countLoftdTerminals(terminals)
  if (count === null) {
    return t(
      'auto.components.settings.managedServers.terminals.unknown',
      'Running terminals: unknown'
    )
  }
  return t(
    'auto.components.settings.managedServers.terminals.count',
    'Running terminals: {{count}}',
    { count }
  )
}

/** Copy for Update anyway; it states only what the forced update was verified to keep. */
export function forceUpdateMessage(t: Translate = translate, uncounted = false): string {
  if (uncounted) {
    return uncountedForceUpdateMessage(t)
  }
  return t(
    'auto.components.settings.managedServers.row.forceUpdate',
    'Terminals are running on this host. They keep running through the update, and their panes reconnect when Agent Loft’s server restarts.'
  )
}

/** Copy for forcing past a terminal count nobody answered: in-process terminals end with the restart. */
export function uncountedForceUpdateMessage(t: Translate = translate): string {
  return t(
    'auto.components.settings.managedServers.row.forceUpdateUncounted',
    'Agent Loft couldn’t count the terminals on this host. The update goes ahead only if no terminal daemon is running there, and any terminals Agent Loft’s server runs itself will end.'
  )
}

export function conversionBlockerLabel(blocker: LoftdMigrationBlocker): string {
  switch (blocker.code) {
    case 'loftd_migration_target_not_found':
      return translate(
        'auto.components.settings.managedServers.blocker.notFound',
        'The SSH host is gone.'
      )
    case 'loftd_migration_target_owned':
    case 'loftd_migration_owner_unrecorded':
      return translate(
        'auto.components.settings.managedServers.blocker.owned',
        'Agent Loft already runs on this SSH host.'
      )
    case 'loftd_migration_direct_ssh_repositories':
    case 'loftd_migration_direct_ssh_folder_workspaces':
      return translate(
        'auto.components.settings.managedServers.blocker.catalog',
        'Projects on this host cannot move yet.'
      )
    case 'loftd_migration_direct_ssh_terminal_leases':
      return translate(
        'auto.components.settings.managedServers.blocker.terminals',
        'Terminals on this host are still running ({{count}}). Close them first.',
        { count: blocker.terminalLeases.length }
      )
    case 'loftd_migration_saved_port_forwards':
      return translate(
        'auto.components.settings.managedServers.blocker.portForwards',
        'Saved port forwards stay with the SSH host.'
      )
    case 'loftd_migration_dependent_state':
      return translate(
        'auto.components.settings.managedServers.blocker.dependents',
        'State that cannot move yet: {{kinds}}.',
        {
          kinds: blocker.dependencies
            .map((dependency) => `${dependencyKindLabel(dependency.kind)} (${dependency.count})`)
            .join(', ')
        }
      )
    case 'loftd_migration_dependency_unverifiable':
      return translate(
        'auto.components.settings.managedServers.blocker.unverifiable',
        'Agent Loft could not read its saved {{sources}}, so it cannot tell what would move.',
        { sources: blocker.sources.map(dependencyKindLabel).join(', ') }
      )
  }
}

// Main's refusal codes, grouped by what the user does next; its English `reason` never reaches UI.
const LIVE_TERMINAL_CODES = new Set([
  'loftd_initial_runtime_live',
  'loftd_update_strands_live_terminals',
  'loftd_update_terminals_running',
  'loftd_update_ends_in_process_terminals',
  'loftd_rollback_orphans_live_terminals',
  'loftd_rollback_strands_live_terminals',
  'loftd_recovery_orphans_live_terminals',
  'loftd_stop_still_running',
  'loftd_host_crossing_waits_for_idle'
])
const UNVERIFIABLE_CODES = new Set([
  'loftd_initial_runtime_unverifiable',
  'loftd_update_terminal_census_unavailable',
  'loftd_update_daemon_protocol_unverifiable',
  'loftd_incumbent_identity_unverifiable',
  'loftd_candidate_preflight_unanswered',
  'loftd_rollback_active_identity_unverifiable',
  'loftd_rollback_census_unavailable',
  'loftd_rollback_daemon_protocol_unverifiable',
  'loftd_rollback_snapshot_unverifiable',
  'loftd_recovery_census_required',
  'loftd_recovery_unverifiable',
  'loftd_stop_cancel_unverifiable'
])
const MIGRATION_CODES = new Set([
  'loftd_rollback_migration_in_progress',
  'loftd_rollback_crosses_migration'
])

export function managedServerOutcomeLabel(
  result: {
    outcome: string
    code?: string
    verdict?: string
  },
  t: Translate = translate
): string {
  const code = result.code ?? ''
  if (code === 'loftd_stop_active_environment') {
    return t(
      'auto.components.settings.managedServers.outcome.defaultServerRowMenu',
      'Not done: this server is the default host for new projects. Change the default from a server’s ⋯ menu before stopping it.'
    )
  }
  // Checked before verdicts: Stop reports a held host as unverifiable.
  if (code === 'loftd_activation_recovery_required') {
    return t(
      'auto.components.settings.managedServers.outcome.recoveryRequired',
      'Not done: an interrupted update or stop holds this host. Use Recover or Cancel stop if Agent Loft offers it, then try again.'
    )
  }
  if (code === 'loftd_snapshot_space_insufficient') {
    return t(
      'auto.components.settings.managedServers.outcome.snapshotSpace',
      'Not done: this host has no room for the copy Agent Loft takes before updating. Free space on the host, then try again.'
    )
  }
  if (code === 'loftd_activation_policy_refused') {
    return t(
      'auto.components.settings.managedServers.outcome.policyRefused',
      'Not done: Agent Loft won’t activate this build on this host. Check the host and update again, or update Agent Loft first if a newer Agent Loft last ran it.'
    )
  }
  if (code === LOFTD_HOST_NEWER_DEFERRAL_CODE) {
    return t(
      'auto.components.settings.managedServers.outcome.hostNewer',
      'Not done: a newer Agent Loft last ran this host’s server. Update Agent Loft, then try again.'
    )
  }
  if (code === 'loftd_candidate_preflight_failed') {
    return t(
      'auto.components.settings.managedServers.outcome.preflightFailed',
      'Not done: the new Agent Loft server failed its startup check on this host, so Agent Loft left the host as it was.'
    )
  }
  if (code === LOFTD_UPDATE_CHATS_RUNNING_CODE) {
    return t(
      'auto.components.settings.managedServers.outcome.chatsRunning',
      'Not done yet: chats are running on this host. Update when they finish.'
    )
  }
  if (code === LOFTD_UPDATE_CHATS_UNCOUNTED_CODE) {
    return t(
      'auto.components.settings.managedServers.outcome.chatsUncounted',
      'Not done yet: this host’s server can’t say whether chats are running, and updating would end them. Update when the host is idle.'
    )
  }
  if (result.verdict === 'live' || LIVE_TERMINAL_CODES.has(code)) {
    return t(
      'auto.components.settings.managedServers.outcome.live',
      'Not done: terminals or kept chats on this server are still active. Close them and try again.'
    )
  }
  if (result.verdict === 'unverifiable' || UNVERIFIABLE_CODES.has(code)) {
    return t(
      'auto.components.settings.managedServers.outcome.unverifiable',
      'Not done: Agent Loft couldn’t confirm what is running on this server. Try again when the host is reachable.'
    )
  }
  if (code === LOFTD_UPDATE_WSL_MOVE_RUNNING_CODE) {
    return t(
      'auto.components.settings.managedServers.outcome.wslMoveRunning',
      'Not done: a project is moving onto this server. Agent Loft updates it once the move finishes.'
    )
  }
  if (MIGRATION_CODES.has(code)) {
    return t(
      'auto.components.settings.managedServers.outcome.migration',
      'Not done: a move onto this server is unfinished. Resume it first.'
    )
  }
  if (code === 'loftd_outgoing_stop_incomplete') {
    return t(
      'auto.components.settings.managedServers.outcome.stopIncomplete',
      'Not done: Agent Loft couldn’t confirm the current server exited, so it did not start the update. Check orcad.log in the server’s install folder under ~/.agent-loft-remote on the host before trying again.'
    )
  }
  if (code === 'loftd_rollback_stop_incomplete') {
    return t(
      'auto.components.settings.managedServers.outcome.rollbackStopIncomplete',
      'Not done: Agent Loft couldn’t confirm the current server exited, so it did not roll back. Check orcad.log in the server’s install folder under ~/.agent-loft-remote on the host before trying again.'
    )
  }
  if (result.outcome === 'deferred' || result.outcome === 'pending') {
    return t(
      'auto.components.settings.managedServers.outcome.deferred',
      'Not done yet: the server isn’t ready for this. Try again later.'
    )
  }
  return t(
    'auto.components.settings.managedServers.outcome.failed',
    'Agent Loft couldn’t finish this on the server. Try again.'
  )
}
