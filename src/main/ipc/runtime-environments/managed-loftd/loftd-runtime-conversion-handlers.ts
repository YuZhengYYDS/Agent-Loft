import { ipcMain } from 'electron'
import type { IpcHandleRegistrar } from '../../lazy-ipc-handle-group'
import type {
  OrcadManagedConversionResult,
  OrcadManagedPendingMigrationRow
} from '../../../../shared/remote-runtime/loftd-lifecycle/loftd-managed-runtime'
import { listPendingManagedOrcadMigrations } from '../../../managed-server/lifecycle/loftd-managed-migration-status'
import { convertSshTargetToManagedOrcad } from '../../../managed-server/lifecycle/loftd-runtime-conversion'
import { conversionCollaborators } from '../../../managed-server/lifecycle/loftd-runtime-conversion-wiring'
import { requiredString } from './loftd-runtime-lifecycle-handlers'

export function registerOrcadRuntimeConversionHandlers(
  getUserDataPath: () => string,
  ipc: IpcHandleRegistrar = ipcMain
): void {
  ipc.handle(
    'runtimeEnvironments:convertSshHostToManagedOrcad',
    (
      _event,
      args: { sshTargetId: string; name: string }
    ): Promise<OrcadManagedConversionResult> => {
      return convertSshTargetToManagedOrcad(getUserDataPath(), {
        sshTargetId: requiredString(args?.sshTargetId, 'SSH target'),
        name: requiredString(args?.name, 'Server name'),
        ...conversionCollaborators()
      })
    }
  )
  ipc.handle(
    'runtimeEnvironments:listPendingOrcadMigrations',
    (): OrcadManagedPendingMigrationRow[] => listPendingManagedOrcadMigrations(getUserDataPath())
  )
}
