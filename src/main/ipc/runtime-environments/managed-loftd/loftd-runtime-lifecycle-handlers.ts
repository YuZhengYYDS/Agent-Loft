import { ipcMain } from 'electron'
import type { IpcHandleRegistrar } from '../../lazy-ipc-handle-group'
import type { LoftdManagedRuntimeStatus } from '../../../../shared/remote-runtime/loftd-lifecycle/loftd-managed-runtime'
import { createManagedLoftdEnvironment } from '../../../managed-server/lifecycle/loftd-runtime-deployment'
import { getManagedLoftdRuntimeStatus } from '../../../managed-server/lifecycle/loftd-runtime-status'

export function registerLoftdRuntimeLifecycleHandlers(
  options: {
    getUserDataPath: () => string
  },
  ipc: IpcHandleRegistrar = ipcMain
): void {
  ipc.handle(
    'runtimeEnvironments:deployLoftd',
    async (_event, args: { name: string; sshTargetId: string; force?: boolean }) =>
      createManagedLoftdEnvironment(options.getUserDataPath(), {
        name: requiredString(args?.name, 'Server name'),
        sshTargetId: requiredString(args?.sshTargetId, 'SSH target'),
        force: args?.force === true
      })
  )
  ipc.handle(
    'runtimeEnvironments:getLoftdStatus',
    (_event, args: { selector: string }): Promise<LoftdManagedRuntimeStatus> =>
      getManagedLoftdRuntimeStatus(
        options.getUserDataPath(),
        requiredString(args?.selector, 'Server')
      )
  )
}

export function requiredString(value: unknown, label: string): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`${label} is required.`)
  }
  return value.trim()
}
