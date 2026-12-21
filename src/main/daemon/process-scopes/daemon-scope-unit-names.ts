import {
  LEGACY_CGROUP_SCOPE_PREFIX,
  LEGACY_DAEMON_SCOPE_UNIT_PREFIX,
  LEGACY_PROVIDER_SCOPE_UNIT_PREFIX,
  LEGACY_TERMINAL_HOST_SCOPE_UNIT_PREFIX,
  LEGACY_TERMINAL_PTY_SCOPE_UNIT_PREFIX
} from '../../../shared/legacy/orca-persisted-names'
import { LOFT_DAEMON_NAMES } from '../../../shared/loft-persisted-names'
import { daemonUsesLoftNames } from '../protocol/daemon-name-generation'

// Units a 1.7.x daemon started outlive it: both names are recognised, new ones are created only
// from the next daemon protocol on.
const loftNames = daemonUsesLoftNames()

export const DAEMON_SCOPE_UNIT_PREFIX = loftNames
  ? LOFT_DAEMON_NAMES.daemonScopeUnitPrefix
  : LEGACY_DAEMON_SCOPE_UNIT_PREFIX
export const TERMINAL_HOST_SCOPE_UNIT_PREFIX = loftNames
  ? LOFT_DAEMON_NAMES.terminalHostScopeUnitPrefix
  : LEGACY_TERMINAL_HOST_SCOPE_UNIT_PREFIX
export const TERMINAL_HOST_SCOPE_UNIT_PREFIXES = [
  LEGACY_TERMINAL_HOST_SCOPE_UNIT_PREFIX,
  LOFT_DAEMON_NAMES.terminalHostScopeUnitPrefix
] as const
export const LEGACY_SCOPE_PREFIX = LEGACY_CGROUP_SCOPE_PREFIX

const DAEMON_SCOPE_UNIT_PREFIXES = [
  LEGACY_DAEMON_SCOPE_UNIT_PREFIX,
  LOFT_DAEMON_NAMES.daemonScopeUnitPrefix
] as const

export function hasDaemonScopeUnitPrefix(unit: string | null | undefined): unit is string {
  return !!unit && DAEMON_SCOPE_UNIT_PREFIXES.some((prefix) => unit.startsWith(prefix))
}

export function hasTerminalHostScopeUnitPrefix(unit: string | null | undefined): unit is string {
  return !!unit && TERMINAL_HOST_SCOPE_UNIT_PREFIXES.some((prefix) => unit.startsWith(prefix))
}

// Restrict unit names even when the caller supplies a non-UUID nonce.
export function daemonScopeUnitName(launchNonce: string): string {
  return `${DAEMON_SCOPE_UNIT_PREFIX}${launchNonce.replace(/[^A-Za-z0-9:_.-]/g, '-')}.scope`
}

export function isLegacyDaemonScopeUnit(unit: string | null): boolean {
  return unit?.startsWith(LEGACY_SCOPE_PREFIX) === true && unit.endsWith('.scope')
}

export function isDaemonScopeUnit(unit: string): boolean {
  return (
    (hasDaemonScopeUnitPrefix(unit) && unit.endsWith('.scope')) || isLegacyDaemonScopeUnit(unit)
  )
}

const LOFT_LAUNCH_ID_PREFIX = LOFT_DAEMON_NAMES.daemonScopeUnitPrefix.replace(/[^A-Za-z0-9]/g, '_')

/** A terminal's or provider's scope in its daemon's slice, named in the daemon unit's generation. */
export function terminalChildScopeUnitPrefix(launchId: string, child: 'pty' | 'provider'): string {
  const loft = launchId.startsWith(LOFT_LAUNCH_ID_PREFIX)
  if (child === 'pty') {
    return loft
      ? LOFT_DAEMON_NAMES.terminalPtyScopeUnitPrefix
      : LEGACY_TERMINAL_PTY_SCOPE_UNIT_PREFIX
  }
  return loft ? LOFT_DAEMON_NAMES.providerScopeUnitPrefix : LEGACY_PROVIDER_SCOPE_UNIT_PREFIX
}
