import type { SshTarget, SshTargetOwner } from './ssh-types'
import { LEGACY_MANAGED_RUNTIME_ID_PREFIX } from '../../legacy/orca-persisted-names'

/** The runtime id phase-3 builds wrote into `owner` before the fence moved to `orcadFence`. */
const LEGACY_MANAGED_LOFTD_RUNTIME_ID_PREFIX = LEGACY_MANAGED_RUNTIME_ID_PREFIX

/** The managed Agent Loft server this host serves, or null for a direct SSH host. */
export function getManagedLoftdFenceEnvironmentId(
  target: Pick<SshTarget, 'loftdFence'> | undefined
): string | null {
  return target?.loftdFence?.environmentId || null
}

/** Every server id a managed-host claim names: its fence and any unfinished setup. */
export function getManagedLoftdClaimEnvironmentIds(
  target: Pick<SshTarget, 'loftdFence' | 'loftdProvisioning'>
): string[] {
  return [target.loftdFence?.environmentId, target.loftdProvisioning?.requestId].filter(
    (id): id is string => id !== undefined
  )
}

/** Reads a legacy `owner` fence, only to migrate it to `orcadFence` on load. */
export function getLegacyManagedLoftdOwnerEnvironmentId(
  owner: SshTargetOwner | undefined
): string | null {
  if (!owner?.runtimeId.startsWith(LEGACY_MANAGED_LOFTD_RUNTIME_ID_PREFIX)) {
    return null
  }
  return owner.runtimeId.slice(LEGACY_MANAGED_LOFTD_RUNTIME_ID_PREFIX.length) || null
}

export function isEphemeralRuntimeSshOwner(owner: SshTargetOwner | undefined): boolean {
  return (
    owner?.type === 'on-demand-runtime' && getLegacyManagedLoftdOwnerEnvironmentId(owner) === null
  )
}

/** Every VM a recipe makes shares its label, so the runtime id keeps their server names unique. */
export function managedLoftdServerName(target: Pick<SshTarget, 'label' | 'owner'>): string {
  const runtimeId = isEphemeralRuntimeSshOwner(target.owner) ? target.owner?.runtimeId : undefined
  return runtimeId ? `${target.label} VM ${runtimeId.slice(-8)}` : target.label
}

/** Refusal for a new desktop automation on a host whose managed Agent Loft server owns its automations. */
export function moveProjectToManagedHostFirst(host: string): string {
  return `Move this project to ${host} first.`
}
