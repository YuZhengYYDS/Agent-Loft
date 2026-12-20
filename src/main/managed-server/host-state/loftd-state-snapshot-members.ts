import {
  LEGACY_DAEMON_STATE_MUTATION_LOCK_FILE,
  LEGACY_DATA_FILE
} from '../../../shared/legacy/orca-persisted-names'
/** Only rollback-owned state: omit regenerable data and state owned by surviving processes. */
export const LOFTD_SNAPSHOT_MEMBERS = [
  'agent-loft-profile-index.json',
  // Legacy layouts still supply migration input.
  LEGACY_DATA_FILE,
  'profiles',
  // Preserve cross-profile move recovery across server rollback.
  'profile-move-intents'
] as const

/** Live daemon ownership and regenerable logs must survive restore untouched. */
export const LOFTD_SNAPSHOT_EXCLUDED = ['daemon', 'logs'] as const

export const ORCAD_STATE_RESTORE_STAGE_DIRNAME = '.orcad-state-restore-stage'

export const ORCAD_STATE_MUTATION_LOCK_DIRNAME = LEGACY_DAEMON_STATE_MUTATION_LOCK_FILE

/** Live mutations outlast stale windows; refresh their activation fence until owner exit. */
export const ORCAD_STATE_MUTATION_FENCE_HEARTBEAT_SECONDS = 60
/** Require several missed beats before reclaiming an exited desktop's lock. */
export const ORCAD_EXITED_OWN_LOCK_QUIET_SECONDS = 3 * ORCAD_STATE_MUTATION_FENCE_HEARTBEAT_SECONDS

export const ORCAD_STATE_MUTATION_BUSY = 'STATE_MUTATION_BUSY'
export const ORCAD_STATE_MUTATION_DEADLINE = 'STATE_MUTATION_DEADLINE'

/** Windows uses a directory snapshot instead of POSIX state.tar. */
export const LOFTD_WINDOWS_SNAPSHOT_STATE_DIRNAME = 'state'

export const ORCAD_SNAPSHOT_FAILURE = 'SNAPSHOT_FAILURE'
