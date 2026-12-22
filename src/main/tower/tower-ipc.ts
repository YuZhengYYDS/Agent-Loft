// Window-only: every window reads the tower and asks for changes here; the service decides.
import { ipcMain } from 'electron'
import type { IpcHandleRegistrar } from '../ipc/lazy-ipc-handle-group'
import type { TowerIntentResult, TowerState } from '../../shared/tower/tower-state-contract'
import { parseTowerIntent } from './tower-intent-schema'
import type { TowerService } from './tower-service'

export function registerTowerHandlers(
  service: () => Promise<Pick<TowerService, 'getState' | 'apply'>>,
  ipc: IpcHandleRegistrar = ipcMain
): void {
  if (ipc === ipcMain) {
    ipcMain.removeHandler('tower:get-state')
    ipcMain.removeHandler('tower:apply')
  }
  ipc.handle('tower:get-state', async (): Promise<TowerState> => (await service()).getState())
  ipc.handle('tower:apply', async (_event, raw: unknown): Promise<TowerIntentResult> => {
    const intent = parseTowerIntent(raw)
    return (await service()).apply(intent)
  })
}
