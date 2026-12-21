import { ipcMain } from 'electron'
import type { IpcHandleRegistrar } from '../../lazy-ipc-handle-group'
import { registerManagedServerActions } from '../../../runtime/hosts/management/managed-server-actions-registry'
import {
  createManagedLoftdActions,
  reclaimManagedLoftdStaleLock,
  restartManagedLoftd,
  type ManagedLoftdActionOptions
} from './managed-loftd-actions'
import { requiredString } from './loftd-runtime-lifecycle-handlers'

export function registerLoftdRuntimeMaintenanceHandlers(
  options: ManagedLoftdActionOptions,
  ipc: IpcHandleRegistrar = ipcMain
): void {
  const actions = createManagedLoftdActions(options)
  // CLI runtime RPC uses these same managedServer actions.
  registerManagedServerActions(actions)
  ipc.handle(
    'runtimeEnvironments:updateLoftd',
    async (
      _event,
      args: {
        selector: string
        force?: boolean
        pastLiveTerminals?: { incumbentVersion?: unknown; uncounted?: unknown }
      }
    ) => {
      const incumbentVersion = args?.pastLiveTerminals?.incumbentVersion
      const pastLiveTerminals =
        args?.pastLiveTerminals &&
        (typeof incumbentVersion === 'string' || incumbentVersion === null)
          ? {
              incumbentVersion,
              ...(args.pastLiveTerminals.uncounted === true ? { uncounted: true as const } : {})
            }
          : undefined
      return actions.update(
        requiredString(args?.selector, 'Server'),
        args?.force === true,
        pastLiveTerminals
      )
    }
  )
  ipc.handle('runtimeEnvironments:rollbackLoftd', async (_event, args: { selector: string }) =>
    actions.rollback(requiredString(args?.selector, 'Server'))
  )
  ipc.handle(
    'runtimeEnvironments:recoverLoftd',
    async (_event, args: { selector: string; acceptChangedState?: boolean }) =>
      actions.recover(requiredString(args?.selector, 'Server'), args?.acceptChangedState === true)
  )
  ipc.handle('runtimeEnvironments:restartLoftd', async (_event, args: { selector: string }) =>
    restartManagedLoftd(options, requiredString(args?.selector, 'Server'))
  )
  ipc.handle(
    'runtimeEnvironments:reclaimLoftdStaleLock',
    async (_event, args: { selector: string; yes?: boolean; expectNonce?: string }) =>
      reclaimManagedLoftdStaleLock(
        options,
        requiredString(args?.selector, 'Server'),
        // A confirmation without the checked record's nonce could clear a lock written since.
        args?.yes === true
          ? { yes: true, expectNonce: requiredString(args.expectNonce, 'The checked lock') }
          : { yes: false }
      )
  )
  ipc.handle('runtimeEnvironments:stopLoftd', async (_event, args: { selector: string }) =>
    actions.stop(requiredString(args?.selector, 'Server'))
  )
  ipc.handle('runtimeEnvironments:cancelLoftdStop', async (_event, args: { selector: string }) =>
    actions.cancelStop(requiredString(args?.selector, 'Server'))
  )
  ipc.handle('runtimeEnvironments:forgetLoftd', async (_event, args: { selector: string }) =>
    actions.forget(requiredString(args?.selector, 'Server'))
  )
}
