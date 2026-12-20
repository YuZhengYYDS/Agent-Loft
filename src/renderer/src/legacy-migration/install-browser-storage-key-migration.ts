// Side effect only. Each page entry imports this first: other modules read storage while they load.
import { migrateWindowBrowserStorageKeys } from './browser-storage-key-migration'

if (typeof window !== 'undefined') {
  migrateWindowBrowserStorageKeys(window)
}
