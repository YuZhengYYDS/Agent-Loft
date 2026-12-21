import { ipcMain } from 'electron'
import type { IpcHandleRegistrar } from '../../lazy-ipc-handle-group'
import type {
  LoftdManagedConversionResult,
  LoftdManagedPendingMigrationRow
} from '../../../../shared/remote-runtime/loftd-lifecycle/loftd-managed-runtime'
import { listPendingManagedLoftdMigrations } from '../../../managed-server/lifecycle/loftd-managed-migration-status'
import { convertSshTargetToManagedLoftd } from '../../../managed-server/lifecycle/loftd-runtime-conversion'
import { conversionCollaborators } from '../../../managed-server/lifecycle/loftd-runtime-conversion-wiring'
import { requiredString } from './loftd-runtime-lifecycle-handlers'

export function registerLoftdRuntimeConversionHandlers(
  getUserDataPath: () => string,
  ipc: IpcHandleRegistrar = ipcMain
): void {
  ipc.handle(
    'runtimeEnvironments:convertSshHostToManagedLoftd',
    (
      _event,
      args: { sshTargetId: string; name: string }
    ): Promise<LoftdManagedConversionResult> => {
      return convertSshTargetToManagedLoftd(getUserDataPath(), {
        sshTargetId: requiredString(args?.sshTargetId, 'SSH target'),
        name: requiredString(args?.name, 'Server name'),
        ...conversionCollaborators()
      })
    }
  )
  ipc.handle(
    'runtimeEnvironments:listPendingLoftdMigrations',
    (): LoftdManagedPendingMigrationRow[] => listPendingManagedLoftdMigrations(getUserDataPath())
  )
}
