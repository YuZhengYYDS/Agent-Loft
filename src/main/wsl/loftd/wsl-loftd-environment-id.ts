import { wslDistroHolderKey } from '../discovery/wsl-distro-holder-record'
import type { WslLoftdHostTarget } from './wsl-loftd-host-target'

const WSL_LOFTD_ENVIRONMENT_ID_PREFIX = 'wsl:'

/** Every registered WSL host's environment id. */
export function defaultWslLoftdEnvironmentId(distro: string): string {
  return `${WSL_LOFTD_ENVIRONMENT_ID_PREFIX}${wslDistroHolderKey(distro)}`
}

/** Synchronous, for callers that only hold an environment id. */
export function isWslLoftdEnvironmentId(environmentId: string): boolean {
  return environmentId.startsWith(WSL_LOFTD_ENVIRONMENT_ID_PREFIX)
}

/** The deploy target for a distro; an explicit environment id or label wins. */
export function wslLoftdHostTarget(
  distro: string,
  options: { environmentId?: string; label?: string }
): WslLoftdHostTarget {
  return {
    kind: 'wsl',
    id: options.environmentId ?? defaultWslLoftdEnvironmentId(distro),
    distro,
    label: options.label ?? distro
  }
}
