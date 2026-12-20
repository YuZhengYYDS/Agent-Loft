import { getActiveProfileStateLocation as resolveActiveProfileStateLocation } from '../../main/persistence/profile-state/offline-access/profile-state-active-location'
import { RuntimeClientError } from '../runtime/connection/types'
import { getDefaultUserDataPath } from '../runtime/profile/metadata'
import { runCliStartupMigrations } from '../../main/legacy-migration/startup-migrations'

export function getActiveProfileStateLocation(userDataPath = getDefaultUserDataPath()) {
  runCliStartupMigrations(userDataPath)
  try {
    return resolveActiveProfileStateLocation(userDataPath)
  } catch (error) {
    throw new RuntimeClientError(
      'runtime_error',
      error instanceof Error ? error.message : String(error)
    )
  }
}
