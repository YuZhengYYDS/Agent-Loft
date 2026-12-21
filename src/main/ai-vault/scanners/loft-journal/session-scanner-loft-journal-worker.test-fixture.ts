import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { spawnWorkerThread } from '../../../worker-threads/worker-thread-spawn'
import type * as LoftJournalWorker from './session-scanner-loft-journal-worker'

let client: LoftJournalWorker.LoftJournalSqliteWorkerClient | null = null

/** Mock factory body: route the journal worker API to a real reader thread running the source entry. */
export function realLoftJournalWorker(actual: typeof LoftJournalWorker): typeof LoftJournalWorker {
  const require = createRequire(import.meta.url)
  const loader = require.resolve('tsx/cjs')
  const entry = resolve('src/main/foreign-sqlite-readers/foreign-sqlite-reader-entry.ts')
  const current = () => {
    client ??= new actual.LoftJournalSqliteWorkerClient({
      workerFactory: () =>
        spawnWorkerThread(`require(${JSON.stringify(loader)}); require(${JSON.stringify(entry)})`, {
          name: 'loft-foreign-sqlite-reader',
          eval: true,
          execArgv: ['--conditions=orca-source']
        })
    })
    return client
  }
  return {
    ...actual,
    getLoftJournalSqliteClient: async () => current(),
    discoverLoftJournalRowsViaWorker: (args) => current().discover(args),
    parseLoftJournalSessionViaWorker: (args) => current().parse(args),
    captureLoftJournalSessionViaWorker: (args) => current().capture(args)
  }
}

export function disposeRealLoftJournalWorker(): void {
  client?.dispose()
  client = null
}
