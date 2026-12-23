// What runs with this runtime's tower: collaboration events for windows, and the Office group sync.
import type { Store } from '../persistence/loading-store/store'
import type { LoftRuntimeService } from '../runtime/loft-runtime'
import { configureTower, towerService } from './tower-runtime'

export function configureRuntimeTower(store: Store, runtime: LoftRuntimeService): void {
  configureTower(
    () => store.getProfileStorageDirectory(),
    async (service, directory) => {
      const { startOfficeGroupSync } = await import('./office-group-runtime')
      const stopOffice = startOfficeGroupSync(runtime, service)
      // The Office sync runs without collaboration events, so a failed start only loses those.
      const stopCollab = await import('./collab-runtime')
        .then(({ startTowerCollab }) => startTowerCollab(runtime, service, directory))
        .catch((error: unknown) => {
          console.error('[tower] collaboration events could not start', error)
          return null
        })
      return () => {
        stopOffice()
        stopCollab?.()
      }
    }
  )
}

/** Opens the tower without a window, so the Office group follows it from the start. */
export function openRuntimeTower(store: Store, runtime: LoftRuntimeService): void {
  configureRuntimeTower(store, runtime)
  void towerService().catch(() => undefined)
}
