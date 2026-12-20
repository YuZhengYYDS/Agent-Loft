import type { LoftdManagedRuntimeStatus } from '../../shared/remote-runtime/loftd-lifecycle/loftd-managed-runtime'
import { countLoftdTerminals } from '../../shared/remote-runtime/loftd-lifecycle/loftd-terminal-census'
import { resolveInvokedCliCommand } from '../orchestration/recovery/runtime-compatibility'

function count(value: number | null): string {
  return value === null ? 'unverifiable' : String(value)
}

export function formatManagedServerStatus(status: LoftdManagedRuntimeStatus): string {
  const lines = [
    `Active version: ${status.activeVersion ?? 'none'}${status.activeAppVersion ? ` (runtime ${status.activeAppVersion})` : ''}`,
    `Previous version: ${status.previousVersion ?? 'none'}${status.rollbackAvailable ? ' (rollback available)' : ''}`,
    `Live terminals: ${count(countLoftdTerminals(status.terminals))}`
  ]
  if (status.recovery) {
    lines.push(
      `Interrupted ${status.recovery.operation} of ${status.recovery.version} (${status.recovery.phase}); run \`${resolveInvokedCliCommand()} environment recover\`.`
    )
  }
  if (status.migration) {
    lines.push(`Migration into this server: ${status.migration.phase}`)
  }
  if (status.deferredUpdate) {
    lines.push(
      `Deferred update to ${status.deferredUpdate.candidateVersion}: ${status.deferredUpdate.reason}`
    )
  }
  if (status.availableUpdate) {
    lines.push(
      `Update available: ${status.availableUpdate}; run \`${resolveInvokedCliCommand()} environment update --environment ${status.environmentId}\`.`
    )
  }
  return lines.join('\n')
}
