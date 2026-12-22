// Window-only: every window reads the tower and asks for changes here; the service decides.
import { ipcMain } from 'electron'
import type { IpcHandleRegistrar } from '../ipc/lazy-ipc-handle-group'
import type { TowerIntentResult, TowerState } from '../../shared/tower/tower-state-contract'
import { noteTowerCollabListener } from './collab-listeners'
import { parseTowerIntent } from './tower-intent-schema'
import type { TowerService } from './tower-service'

export function registerTowerHandlers(
  service: () => Promise<Pick<TowerService, 'getState' | 'apply'>>,
  ipc: IpcHandleRegistrar = ipcMain
): void {
  if (ipc === ipcMain) {
    ipcMain.removeHandler('tower:get-state')
    ipcMain.removeHandler('tower:apply')
    ipcMain.removeHandler('tower:collab-listen')
  }
  ipc.handle('tower:get-state', async (): Promise<TowerState> => (await service()).getState())
  ipc.handle('tower:apply', async (_event, raw: unknown): Promise<TowerIntentResult> => {
    const intent = parseTowerIntent(raw)
    return (await service()).apply(intent)
  })
  // Opens the service too, so the collaboration source is running for the window that listens.
  ipc.handle('tower:collab-listen', async (event, listening: unknown): Promise<void> => {
    noteTowerCollabListener(event.sender, listening === true)
    if (listening === true) {
      await service()
    }
  })
}
