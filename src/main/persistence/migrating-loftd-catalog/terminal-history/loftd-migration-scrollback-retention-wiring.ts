import type { Store } from '../../loading-store/store'
import {
  listLoftdMigrationSourceCutovers,
  setLoftdMigrationJournalChangeListener
} from '../cutover-journals/loftd-migration-cutover-journal'

export function installLoftdMigrationScrollbackRetention(
  userDataPath: string,
  store: Pick<Store, 'syncLoftdMigrationScrollbackRetention'>
): void {
  const sync = (path: string): void => {
    try {
      // Retain bytes until durable commit/abort; closed tabs must still upload on retry.
      const pending = listLoftdMigrationSourceCutovers(path).filter(
        (cutover) => cutover.phase === 'source-fenced' || cutover.phase === 'destination-staged'
      )
      store.syncLoftdMigrationScrollbackRetention(pending.map((cutover) => cutover.manifest))
    } catch (error) {
      // An unreadable journal keeps whatever is held; releasing on a guess could lose bytes.
      console.warn('[orcad-migration] Could not sync scrollback retention:', error)
    }
  }
  setLoftdMigrationJournalChangeListener(sync)
  sync(userDataPath)
}
