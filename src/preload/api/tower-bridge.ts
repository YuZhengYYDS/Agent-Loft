import { ipcRenderer } from 'electron'
import type { TowerBridge } from '../../shared/tower/tower-bridge-types'
import type { TowerCollabEvent } from '../../shared/tower/tower-collab-contract'
import type { TowerState } from '../../shared/tower/tower-state-contract'
import { subscribeToIpc } from './subscribe-to-ipc'

export const towerApi = {
  getState: () => ipcRenderer.invoke('tower:get-state'),
  apply: (intent) => ipcRenderer.invoke('tower:apply', intent),
  onChanged: (listener) =>
    subscribeToIpc('tower:changed', (_event, state: TowerState) => listener(state)),
  onCollabEvent: (listener) => {
    const stop = subscribeToIpc('tower:collab-event', (_event, event: TowerCollabEvent) =>
      listener(event)
    )
    // The main process reads collaboration facts only while a window listens.
    const tell = (listening: boolean): void =>
      void ipcRenderer.invoke('tower:collab-listen', listening).catch(() => undefined)
    tell(true)
    let stopped = false
    return () => {
      if (!stopped) {
        stopped = true
        stop()
        tell(false)
      }
    }
  }
} satisfies TowerBridge
