import { app, ipcMain } from 'electron'
import { readWorkspaceMoveNotices } from '../legacy-migration/workspace-move-journal'

export function registerWorkspaceMoveHandlers(): void {
  ipcMain.handle('app:getWorkspaceMoveNotices', () =>
    readWorkspaceMoveNotices(app.getPath('userData'))
  )
}
