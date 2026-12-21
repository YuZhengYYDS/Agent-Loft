// Bound persistent artifact caches while retaining materialized, live-server and daemon slots.
// Unknown machine/boot ownership must preserve slots too.
import { existsSync } from 'node:fs'
import { readdir, rename, rm, stat } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { nodeRuntimeAsset } from '../../../shared/node-runtime/node-runtime-pin'
import { LOFTD_LOCK_FILE_NAMES } from '../instance-lock/loftd-instance-lock'
import { readLoftdInstanceLockRecord } from '../instance-lock/loftd-instance-lock-record'
import { loftdPeerPidIsJudgeableHere } from '../instance-lock/loftd-lock-holder-locality'
import { legacyLoftdArtifactCacheRoot, loftdArtifactCacheRoot } from './loftd-artifact-cache-roots'
import { materializedLoftdArtifactVersions } from './loftd-artifact-materializer'
import { loftdArtifactSlotVersion } from './loftd-artifact-slot-name'
import { isProcessAlive } from '../../daemon/endpoint/identity/daemon-process-inspection'
import {
  defaultLoftdSlotPeerJudge,
  liveDaemonLoftdSlots,
  type LoftdSlotPeerJudge
} from './loftd-daemon-slot-pins'

/** In-use slot plus two others, or the newest three when none is in use. */
const LOFTD_ARTIFACT_CACHE_KEEP = 3

type LoftdArtifactCachePruneOptions = {
  keep?: number
  inUseVersions?: ReadonlySet<string>
}

/** Evict old version slots per target, keeping the in-use version and the newest others.
 *  Only names that parse as slots are candidates: `runtimes/` and staging dirs are never evicted (#38181). */
export async function pruneLoftdArtifactCache(
  cacheRoot: string,
  options: LoftdArtifactCachePruneOptions = {}
): Promise<string[]> {
  const keep = options.keep ?? LOFTD_ARTIFACT_CACHE_KEEP
  const inUse = options.inUseVersions ?? new Set<string>()
  const removed: string[] = []
  for (const target of await listNames(cacheRoot)) {
    // Only target directories hold slots; `node/` is the runtime archive cache.
    if (!nodeRuntimeAsset(target)) {
      continue
    }
    const targetRoot = join(cacheRoot, target)
    const slots = await Promise.all(
      (await listNames(targetRoot)).flatMap((name) => {
        const version = loftdArtifactSlotVersion(name)
        return version
          ? [mtimeOf(join(targetRoot, name)).then((mtimeMs) => ({ name, version, mtimeMs }))]
          : []
      })
    )
    const present = slots.filter(
      (slot): slot is { name: string; version: string; mtimeMs: number } => slot.mtimeMs !== null
    )
    // The in-use version consumes one keep slot; otherwise retain the newest keep versions.
    const othersToKeep = present.some((slot) => inUse.has(slot.version)) ? keep - 1 : keep
    const others = present
      .filter((slot) => !inUse.has(slot.version))
      .sort((left, right) => right.mtimeMs - left.mtimeMs)
    for (const [index, slot] of others.entries()) {
      if (index < othersToKeep) {
        continue
      }
      const path = join(targetRoot, slot.name)
      try {
        await rm(path, { recursive: true, force: true })
        removed.push(path)
      } catch (error) {
        console.warn(`[loftd-artifacts] could not evict ${path}:`, error)
      }
    }
  }
  return removed
}

export async function pruneDesktopLoftdArtifactCache(
  userDataPath: string,
  alsoInUse: readonly string[] = []
): Promise<string[]> {
  const cacheRoot = loftdArtifactCacheRoot(userDataPath)
  const legacyRoot = legacyLoftdArtifactCacheRoot(userDataPath)
  await removeLegacyCacheTrash(legacyRoot)
  const judge = defaultLoftdSlotPeerJudge()
  const daemonSlots = liveDaemonLoftdSlots(
    userDataPath,
    [cacheRoot, legacyRoot],
    isProcessAlive,
    judge
  )
  if (!daemonSlots) {
    // An unreadable daemon record could name any slot; evicting nothing is the safe answer.
    return []
  }
  const live = liveLocalLoftdServeVersion(userDataPath, isProcessAlive, judge)
  const inUseVersions = new Set([
    ...materializedLoftdArtifactVersions(),
    ...(live ? [live] : []),
    ...daemonSlots.flatMap((slot) => loftdArtifactSlotVersion(slot) ?? []),
    ...alsoInUse
  ])
  const removed = await pruneLoftdArtifactCache(cacheRoot, { inUseVersions })
  removed.push(
    ...(await retireLegacyArtifactCache(
      userDataPath,
      legacyRoot,
      live,
      isProcessAlive,
      judge,
      inUseVersions
    ))
  )
  return removed
}

/** A retired cache whose delete was cut short stays behind under a trash name; nothing reads it. */
async function removeLegacyCacheTrash(legacyRoot: string): Promise<void> {
  const parent = dirname(legacyRoot)
  const prefix = `${basename(legacyRoot)}.trash-`
  for (const name of await listNames(parent)) {
    if (name.startsWith(prefix)) {
      await rm(join(parent, name), { recursive: true, force: true }).catch(() => undefined)
    }
  }
}

/** 1.8.0 materializes into the new folder only; the 1.7.x one goes once no daemon or server runs from it. */
async function retireLegacyArtifactCache(
  userDataPath: string,
  legacyRoot: string,
  liveServeVersion: string | null,
  isAlive: (pid: number) => boolean,
  judge: LoftdSlotPeerJudge,
  inUseVersions: ReadonlySet<string>
): Promise<string[]> {
  if (!existsSync(legacyRoot)) {
    return []
  }
  const pinned = liveDaemonLoftdSlots(userDataPath, [legacyRoot], isAlive, judge)
  if (!pinned || pinned.length > 0 || liveServeVersion !== null) {
    return pruneLoftdArtifactCache(legacyRoot, { inUseVersions })
  }
  try {
    // One rename retires the folder at once; the slow delete then runs on a name nothing reads.
    const trash = `${legacyRoot}.trash-${process.pid}-${Date.now()}`
    await rename(legacyRoot, trash)
    await rm(trash, { recursive: true, force: true })
    return [legacyRoot]
  } catch (error) {
    console.warn(`[loftd-artifacts] could not remove ${legacyRoot}:`, error)
    return []
  }
}

/** Keep slots used by local servers, including unverifiable ownership from other machines/boots. */
export function liveLocalLoftdServeVersion(
  userDataPath: string,
  isAlive: (pid: number) => boolean = isProcessAlive,
  judge: LoftdSlotPeerJudge = defaultLoftdSlotPeerJudge()
): string | null {
  // A 1.7.0 or older serve holds only the legacy lock.
  for (const name of LOFTD_LOCK_FILE_NAMES) {
    const record = readLoftdInstanceLockRecord(join(userDataPath, name))
    if (!record || record.role === 'desktop') {
      continue
    }
    const judgeable = loftdPeerPidIsJudgeableHere(record, judge.self, () =>
      judge.dataRootIsOnLocalDisk(userDataPath)
    )
    if (!judgeable || isAlive(record.pid)) {
      return record.version
    }
  }
  return null
}

async function listNames(directory: string): Promise<string[]> {
  try {
    return await readdir(directory)
  } catch {
    return []
  }
}

async function mtimeOf(path: string): Promise<number | null> {
  try {
    const info = await stat(path)
    return info.isDirectory() ? info.mtimeMs : null
  } catch {
    return null
  }
}
