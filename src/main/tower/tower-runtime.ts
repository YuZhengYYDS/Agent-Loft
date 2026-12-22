// This process's one TowerService, opened on first use from the active profile's folder.
import { app, BrowserWindow } from 'electron'
import { join } from 'node:path'
import { createTowerStateFile, TOWER_STATE_FILE_NAME } from './tower-state-file'
import { TowerService } from './tower-service'

let profileDirectory: (() => string) | null = null
let opening: Promise<TowerService> | null = null

/** One window failing (closed or crashed mid-send) never keeps the message from the others. */
export function sendToEveryWindow(channel: string, payload: unknown): void {
  for (const window of BrowserWindow.getAllWindows()) {
    try {
      if (!window.isDestroyed() && !window.webContents.isDestroyed()) {
        window.webContents.send(channel, payload)
      }
    } catch (error) {
      console.error(`[tower] could not send ${channel} to a window`, error)
    }
  }
}

async function open(directory: string): Promise<TowerService> {
  const storage = createTowerStateFile(join(directory, TOWER_STATE_FILE_NAME))
  const service = new TowerService(await storage.load(), { storage, broadcast: sendToEveryWindow })
  app.once('will-quit', () => service.dispose())
  return service
}

/** Names the profile folder; read only when the service is first needed. */
export function configureTower(directory: () => string): void {
  profileDirectory ??= directory
}

/** Rejects while a bad state file cannot be moved aside, and tries again on the next call. */
export function towerService(): Promise<TowerService> {
  if (opening) {
    return opening
  }
  if (!profileDirectory) {
    return Promise.reject(new Error('The tower has no profile folder yet'))
  }
  const attempt = open(profileDirectory())
  opening = attempt
  attempt.catch((error: unknown) => {
    console.error('[tower] could not open the tower state', error)
    if (opening === attempt) {
      opening = null
    }
  })
  return attempt
}
