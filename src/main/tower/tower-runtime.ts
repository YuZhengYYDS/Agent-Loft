// This process's one TowerService, opened on first use from the active profile's folder.
import { app, BrowserWindow } from 'electron'
import { join } from 'node:path'
import { createTowerStateFile, TOWER_STATE_FILE_NAME } from './tower-state-file'
import { TowerService } from './tower-service'

/** Starts what feeds collaboration events to an open service; resolves to what stops it. */
export type TowerCollabStart = (service: TowerService, directory: string) => Promise<() => void>

let profileDirectory: (() => string) | null = null
let startCollab: TowerCollabStart | null = null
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
  const state = await storage.load()
  const service = new TowerService(state, {
    storage,
    broadcast: sendToEveryWindow,
    startedFromFallback: storage.loadedFallback(),
    startedFromUnreadable: storage.loadedUnreadable()
  })
  let quit = false
  let stopCollab: (() => void) | null = null
  app.once('will-quit', () => {
    quit = true
    stopCollab?.()
    service.dispose()
  })
  // The tower works without its collaboration events: a failed start is only logged.
  void startCollab?.(service, directory).then(
    (stop) => {
      if (quit) {
        stop()
      } else {
        stopCollab = stop
      }
    },
    (error: unknown) => console.error('[tower] collaboration events could not start', error)
  )
  return service
}

/** Names the profile folder; read only when the service is first needed. */
export function configureTower(directory: () => string, collab?: TowerCollabStart): void {
  profileDirectory ??= directory
  startCollab ??= collab ?? null
}

/** Rejects while a repaired state file cannot be saved, and tries again on the next call. */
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
