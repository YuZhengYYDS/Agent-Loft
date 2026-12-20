// Step 1.8.0/plugin-marketplace-ids: re-key catalog sources from the 1.7.x id domain.
import {
  closeSync,
  existsSync,
  fsyncSync,
  openSync,
  readFileSync,
  renameSync,
  rmSync,
  writeSync
} from 'node:fs'
import { join } from 'node:path'
import { pluginMarketplaceGitSourceSchema } from '../../../shared/plugins/catalog/plugin-marketplace'
import { legacyMarketplaceSourceId, marketplaceSourceId } from './plugin-marketplace-source-id'

type Rekey = { from: string; to: string }

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

export type RekeyWrite = (path: string, text: string) => void

function writeDurably(path: string, text: string): void {
  const staged = `${path}.${process.pid}.rekey`
  const fd = openSync(staged, 'w', 0o644)
  try {
    writeSync(fd, text)
    fsyncSync(fd)
  } finally {
    closeSync(fd)
  }
  renameSync(staged, path)
}

const json = (value: unknown, compact: boolean): string =>
  compact ? `${JSON.stringify(value)}\n` : `${JSON.stringify(value, null, 2)}\n`

/** Copies a snapshot under its new id; the old file stays until sources.json names the new id. */
function copySnapshot(dir: string, { from, to }: Rekey, suffix: string, write: RekeyWrite): void {
  const source = join(dir, `${from}${suffix}`)
  if (!existsSync(source)) {
    return
  }
  const snapshot: unknown = JSON.parse(readFileSync(source, 'utf8'))
  if (!isRecord(snapshot) || snapshot.sourceId !== from) {
    throw new Error(`${source} does not belong to source ${from}`)
  }
  write(join(dir, `${to}${suffix}`), json({ ...snapshot, sourceId: to }, true))
}

/** Ordered so a crash at any point leaves either the old keys or the new ones readable. */
export function rekeyPluginMarketplaceSources(
  userDataPath: string,
  write: RekeyWrite = writeDurably
): Rekey[] {
  // Same dir as getPluginsDataDir, inlined to keep plugin discovery out of startup.
  const root = join(userDataPath, 'plugins-data', 'marketplaces')
  const sourcesPath = join(root, 'sources.json')
  if (!existsSync(sourcesPath)) {
    return []
  }
  const file: unknown = JSON.parse(readFileSync(sourcesPath, 'utf8'))
  if (!isRecord(file) || !Array.isArray(file.sources)) {
    throw new Error(`${sourcesPath} is not a catalog source list`)
  }
  const entries: unknown[] = file.sources
  const rekeys: Rekey[] = []
  const sources = entries.map((entry) => {
    const parsed = isRecord(entry) ? pluginMarketplaceGitSourceSchema.safeParse(entry.source) : null
    if (!isRecord(entry) || !parsed?.success) {
      throw new Error(`${sourcesPath} has a source this build cannot read`)
    }
    const rekey = {
      from: legacyMarketplaceSourceId(parsed.data),
      to: marketplaceSourceId(parsed.data)
    }
    if (entry.id !== rekey.from && entry.id !== rekey.to) {
      throw new Error(`${sourcesPath} has a source whose id matches neither domain`)
    }
    // A source already re-keyed still sheds snapshots an interrupted run left under its old id.
    rekeys.push(rekey)
    return entry.id === rekey.from ? { ...entry, id: rekey.to } : entry
  })
  const snapshots = join(root, 'snapshots')
  const pending = rekeys.filter(({ from }) =>
    entries.some((entry) => isRecord(entry) && entry.id === from)
  )
  for (const rekey of pending) {
    copySnapshot(snapshots, rekey, '.v2.json', write)
    copySnapshot(snapshots, rekey, '.json', write)
  }
  if (pending.length > 0) {
    // The commit point: from here on the new ids are the readable ones.
    write(sourcesPath, json({ ...file, sources }, false))
  }
  for (const { from } of rekeys) {
    rmSync(join(snapshots, `${from}.v2.json`), { force: true })
    rmSync(join(snapshots, `${from}.json`), { force: true })
  }
  return pending
}
