import {
  LEGACY_CGROUP_SCOPE_PREFIX,
  LEGACY_DAEMON_SCOPE_UNIT_PREFIX
} from '../../../shared/legacy/orca-persisted-names'

// Scopes of daemons a 1.7.x app started outlive it, so their names stay until M2b moves them.
export const DAEMON_SCOPE_UNIT_PREFIX = LEGACY_DAEMON_SCOPE_UNIT_PREFIX
export const LEGACY_SCOPE_PREFIX = LEGACY_CGROUP_SCOPE_PREFIX
