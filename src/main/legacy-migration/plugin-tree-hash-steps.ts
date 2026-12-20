// Step 1.8.0/plugin-tree-hash: installed plugins move from the 1.7.x tree-hash domain to the new one.
import {
  closeSync,
  cpSync,
  existsSync,
  fsyncSync,
  lstatSync,
  openSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeSync
} from 'node:fs'
import { join } from 'node:path'
import { PLUGIN_CONTENT_HASH_PATTERN } from '../../shared/plugins/installation/plugin-install-lockfile'
import {
  isQualifiedPluginKey,
  parseHostPluginManifest,
  PLUGIN_MANIFEST_FILENAME
} from '../../shared/plugins/manifest/plugin-manifest'
import { fingerprintPluginConsent } from '../../shared/plugins/approval/plugin-consent-fingerprint'
import { withoutByteOrderMark } from '../../shared/text/byte-order-mark'
import {
  PLUGIN_CONSENT_MOVES_FILE,
  type PluginConsentMoves
} from '../../shared/plugins/approval/plugin-consent-moves'
import { hashPluginTreeBothDomainsSync } from './plugin-tree-hash-sync'
import type { MigrationStep, MigrationStepResult } from './migration-runner'
import { legacyHolderDeferral, type ProfileMigrationContext } from './profile-file-steps'

type Json = Record<string, unknown>

const STAGING_PREFIX = '.rehash-'
const PROVENANCE_DIRECTORY = '.install-provenance'
const POINTER_FILES = ['current', '.rolled-back-from'] as const
const LOCKFILE = 'plugins.lock.json'

const isRecord = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

export type RehashWrite = (path: string, text: string) => void

function writeDurably(path: string, text: string): void {
  const staged = `${path}.${process.pid}.rehash`
  const fd = openSync(staged, 'w', 0o600)
  try {
    writeSync(fd, text)
    fsyncSync(fd)
  } finally {
    closeSync(fd)
  }
  renameSync(staged, path)
}

function readJson(path: string): unknown {
  return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null
}

function readText(path: string): string | null {
  return existsSync(path) ? readFileSync(path, 'utf8').trim() : null
}

/** The consent fingerprint the install would get under `contentHash`; null if its manifest is unreadable. */
function consentFingerprintFor(versionDir: string, contentHash: string): string | null {
  try {
    const text = withoutByteOrderMark(
      readFileSync(join(versionDir, PLUGIN_MANIFEST_FILENAME), 'utf8')
    )
    const parsed = parseHostPluginManifest(JSON.parse(text))
    return parsed.ok ? fingerprintPluginConsent(parsed.manifest, contentHash) : null
  } catch {
    return null
  }
}

/** Lock and provenance entries name their fingerprint `capabilityHash` (v1) or `consentFingerprint`. */
function movedEntry(entry: Json, to: string, fingerprints: Rekey['fingerprints']): Json {
  const next: Json = { ...entry, contentHash: to }
  if (fingerprints) {
    for (const field of ['capabilityHash', 'consentFingerprint']) {
      if (next[field] === fingerprints.from) {
        next[field] = fingerprints.to
      }
    }
  }
  return next
}

type Rekey = {
  from: string
  to: string
  fingerprints: { from: string; to: string } | null
}

function isBundled(pluginDir: string, contentHash: string): boolean {
  const provenance = readJson(join(pluginDir, PROVENANCE_DIRECTORY, `${contentHash}.json`))
  const entry = isRecord(provenance) ? provenance.entry : null
  return isRecord(entry) && isRecord(entry.source) && entry.source.kind === 'bundled'
}

/** Copies under the new name through a staging folder, so `<to>/` is either absent or complete. */
function copyVersion(pluginDir: string, { from, to }: Rekey): void {
  const target = join(pluginDir, to)
  if (existsSync(target)) {
    return
  }
  const staging = join(pluginDir, `${STAGING_PREFIX}${to}`)
  rmSync(staging, { recursive: true, force: true })
  cpSync(join(pluginDir, from), staging, { recursive: true, verbatimSymlinks: true })
  const copied = hashPluginTreeBothDomainsSync(staging)
  if (!copied.ok || copied.current !== to) {
    rmSync(staging, { recursive: true, force: true })
    throw new Error(`copy of ${pluginDir}/${from} does not match ${to}`)
  }
  renameSync(staging, target)
}

/**
 * Re-hashes one plugin's versions. A crash at any point leaves the pointer naming a complete,
 * verified folder; the step runs again and finishes the rest.
 */
function rehashPlugin(
  pluginsDir: string,
  pluginKey: string,
  write: RehashWrite,
  log: (message: string) => void
): { rekeys: Rekey[]; current: Rekey | null } {
  const pluginDir = join(pluginsDir, pluginKey)
  const names = readdirSync(pluginDir)
  for (const name of names) {
    if (name.startsWith(STAGING_PREFIX)) {
      rmSync(join(pluginDir, name), { recursive: true, force: true })
    }
  }
  const rekeys: Rekey[] = []
  for (const name of names) {
    if (
      !PLUGIN_CONTENT_HASH_PATTERN.test(name) ||
      !lstatSync(join(pluginDir, name)).isDirectory()
    ) {
      continue
    }
    // Bundled installs keep their 1.7.x hash; bootstrap replaces them through previousHashes.
    if (isBundled(pluginDir, name)) {
      continue
    }
    const hashes = hashPluginTreeBothDomainsSync(join(pluginDir, name))
    if (!hashes.ok) {
      log(`left ${pluginKey}/${name} as is: ${hashes.error}`)
      continue
    }
    if (hashes.current === name) {
      continue
    }
    if (hashes.legacy !== name) {
      log(`left ${pluginKey}/${name} as is: its files no longer match its hash`)
      continue
    }
    const from = consentFingerprintFor(join(pluginDir, name), name)
    const to = consentFingerprintFor(join(pluginDir, name), hashes.current)
    rekeys.push({
      from: name,
      to: hashes.current,
      fingerprints: from && to && from !== to ? { from, to } : null
    })
  }
  if (rekeys.length === 0) {
    return { rekeys, current: null }
  }
  const provenanceDir = join(pluginDir, PROVENANCE_DIRECTORY)
  for (const rekey of rekeys) {
    copyVersion(pluginDir, rekey)
    const provenance = readJson(join(provenanceDir, `${rekey.from}.json`))
    if (isRecord(provenance) && isRecord(provenance.entry)) {
      const entry = movedEntry(provenance.entry, rekey.to, rekey.fingerprints)
      write(
        join(provenanceDir, `${rekey.to}.json`),
        JSON.stringify({ ...provenance, entry }, null, 2)
      )
    }
  }
  let current: Rekey | null = null
  for (const file of POINTER_FILES) {
    const pointer = readText(join(pluginDir, file))
    // `to` too: a run that crashed after moving the pointer still owes the lock and consent.
    const rekey = rekeys.find(({ from, to }) => pointer === from || pointer === to)
    if (rekey && pointer === rekey.from) {
      // `current` is the commit point: from here on discovery loads the new folder.
      write(join(pluginDir, file), rekey.to)
    }
    current = file === 'current' && rekey ? rekey : current
  }
  return { rekeys, current }
}

function updateLockfile(pluginsDir: string, moved: Map<string, Rekey[]>, write: RehashWrite): void {
  const path = join(pluginsDir, LOCKFILE)
  const lock = readJson(path)
  if (!isRecord(lock) || !isRecord(lock.plugins)) {
    return
  }
  let changed = false
  const plugins: Json = { ...lock.plugins }
  for (const [pluginKey, rekeys] of moved) {
    const entry = plugins[pluginKey]
    const rekey = isRecord(entry)
      ? rekeys.find(({ from }) => from === entry.contentHash)
      : undefined
    if (isRecord(entry) && rekey) {
      plugins[pluginKey] = movedEntry(entry, rekey.to, rekey.fingerprints)
      changed = true
    }
  }
  if (changed) {
    write(path, JSON.stringify({ ...lock, plugins }, null, 2))
  }
}

function recordConsentMoves(pluginsDir: string, moves: PluginConsentMoves, write: RehashWrite) {
  if (Object.keys(moves).length === 0) {
    return
  }
  const path = join(pluginsDir, PLUGIN_CONSENT_MOVES_FILE)
  const existing = readJson(path)
  const previous = isRecord(existing) && isRecord(existing.moves) ? existing.moves : {}
  write(path, `${JSON.stringify({ version: 1, moves: { ...previous, ...moves } }, null, 2)}\n`)
}

/** Re-hashes every installed plugin under `<userData>/plugins`; returns the keys it moved. */
export function rehashInstalledPlugins(
  userDataPath: string,
  log: (message: string) => void,
  write: RehashWrite = writeDurably
): string[] {
  const pluginsDir = join(userDataPath, 'plugins')
  if (!existsSync(pluginsDir)) {
    return []
  }
  const moved = new Map<string, Rekey[]>()
  const consentMoves: PluginConsentMoves = {}
  const failures: unknown[] = []
  for (const entry of readdirSync(pluginsDir, { withFileTypes: true })) {
    if (!entry.isDirectory() || !isQualifiedPluginKey(entry.name)) {
      continue
    }
    try {
      const { rekeys, current } = rehashPlugin(pluginsDir, entry.name, write, log)
      if (rekeys.length > 0) {
        moved.set(entry.name, rekeys)
      }
      if (current?.fingerprints) {
        consentMoves[entry.name] = current.fingerprints
      }
    } catch (error) {
      failures.push(error)
    }
  }
  updateLockfile(pluginsDir, moved, write)
  recordConsentMoves(pluginsDir, consentMoves, write)
  // Only now that pointers, lock and consent name the new folders.
  for (const [pluginKey, rekeys] of moved) {
    for (const { from } of rekeys) {
      rmSync(join(pluginsDir, pluginKey, from), { recursive: true, force: true })
      rmSync(join(pluginsDir, pluginKey, PROVENANCE_DIRECTORY, `${from}.json`), { force: true })
    }
  }
  if (failures.length > 0) {
    throw new AggregateError(failures, `${failures.length} plugin installs were not re-hashed`)
  }
  return [...moved.keys()]
}

/** 1.7.x cached catalogs from orca-catalog.json / orca-marketplace.json, with old-domain hashes. */
export function dropLegacyCatalogSnapshots(userDataPath: string): number {
  const dir = join(userDataPath, 'plugins-data', 'marketplaces', 'snapshots')
  if (!existsSync(dir)) {
    return 0
  }
  const files = readdirSync(dir).filter((name) => name.endsWith('.json'))
  for (const name of files) {
    rmSync(join(dir, name), { force: true })
  }
  return files.length
}

function rehashPlugins(context: ProfileMigrationContext): MigrationStepResult {
  const deferral = legacyHolderDeferral(context)
  if (deferral) {
    return deferral
  }
  const dropped = dropLegacyCatalogSnapshots(context.root)
  if (dropped > 0) {
    context.log(`dropped ${dropped} cached 1.7.x plugin catalog(s)`)
  }
  const moved = rehashInstalledPlugins(context.root, context.log)
  if (moved.length > 0) {
    context.log(`re-hashed ${moved.length} installed plugin(s)`)
  }
  return { status: 'done' }
}

export const PLUGIN_TREE_HASH_STEP: MigrationStep<ProfileMigrationContext> = {
  id: '1.8.0/plugin-tree-hash',
  run: rehashPlugins
}
