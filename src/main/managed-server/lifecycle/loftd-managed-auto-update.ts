import {
  planManagedLoftdAutoUpdate,
  type ManagedLoftdAutoUpdateSkip
} from './loftd-managed-update-decision'
import { LoftdCrashLoopError } from './loftd-managed-crash-loop'
import { materializeLoftdArtifact } from '../../loftd/artifact-slots/loftd-artifact-materializer'
import {
  LoftdArtifactsUnavailableError,
  LoftdHostUnsupportedError
} from '../../loftd/diagnostics/loftd-host-unavailable'
import { findIncompleteManagedLoftdMigration } from './loftd-managed-migration-status'
import { LOFTD_ACTIVATION_FENCE_BUSY_CODE } from '../activation/loftd-activation-fence-hold'
import { resolveLinkedLoftdContext } from './loftd-managed-runtime-context'
import { runManagedLoftdUpdate } from './loftd-runtime-maintenance'
import { withManagedLoftdLifecycle } from './loftd-managed-lifecycle'
import type { LoftdUpdateDeferCode } from '../activation/loftd-update-plan'
import { readLocalFullVersion } from '../install/remote-versioned-install'

export type ManagedLoftdAutoUpdateOutcome =
  | { outcome: 'skipped'; reason: ManagedLoftdAutoUpdateSkip }
  | { outcome: 'updated'; activeVersion: string }
  | { outcome: 'deferred'; code: string; reason: string }
  /** Candidate rejection or update failure; consult host state before assuming the incumbent serves. */
  | { outcome: 'failed'; reason: string }

const WAITING_CODES: ReadonlySet<string> = new Set<
  LoftdUpdateDeferCode | typeof LOFTD_ACTIVATION_FENCE_BUSY_CODE
>([
  LOFTD_ACTIVATION_FENCE_BUSY_CODE,
  'loftd_update_terminals_running',
  'loftd_update_terminal_census_unavailable',
  'loftd_update_strands_live_terminals',
  'loftd_update_daemon_protocol_unverifiable',
  'loftd_update_ends_in_process_terminals',
  'loftd_update_chats_running',
  'loftd_update_chats_uncounted',
  'loftd_host_crossing_waits_for_idle'
])

/** Temporary deferrals retry on later connects; interrupted activations require recovery. */
export function isWaitingLoftdUpdateDeferral(code: string): boolean {
  return WAITING_CODES.has(code)
}

export async function autoUpdateManagedLoftdEnvironment(
  userDataPath: string,
  args: {
    environmentId: string
    appVersion: string
    /** Read under the lifecycle lock to observe prior overlapping attempts. */
    failedBefore: () => boolean
    onUpdating: () => void
  }
): Promise<ManagedLoftdAutoUpdateOutcome> {
  return await withManagedLoftdLifecycle(userDataPath, args.environmentId, async (managed) => {
    // Restarting during migration would race cutover staging.
    if (findIncompleteManagedLoftdMigration(userDataPath, managed.environment.id)) {
      return { outcome: 'skipped', reason: 'migrating' }
    }
    const context = await resolveLinkedLoftdContext(managed.environment, managed.deployment)
    const candidateVersion = await bundledManagedLoftdVersion(context.serverTarget)
    const plan = planManagedLoftdAutoUpdate({
      record: context.activationRecord,
      candidateVersion,
      appVersion: args.appVersion,
      failedBefore: args.failedBefore()
    })
    if (plan.action === 'skip') {
      return { outcome: 'skipped', reason: plan.reason }
    }
    args.onUpdating()
    let lockedSkip: ManagedLoftdAutoUpdateSkip | null = null
    try {
      const result = await runManagedLoftdUpdate(userDataPath, managed, context, {
        // Another desktop may activate or stop a newer build during upload; recheck under the fence.
        admitRecord: (record) => {
          const locked = planManagedLoftdAutoUpdate({
            record,
            candidateVersion,
            appVersion: args.appVersion,
            failedBefore: false
          })
          if (locked.action === 'update') {
            return null
          }
          lockedSkip = locked.reason
          return `Auto-update skipped under the host fence: ${locked.reason}.`
        }
      })
      if (lockedSkip) {
        return { outcome: 'skipped', reason: lockedSkip }
      }
      if (result.outcome !== 'deferred') {
        return { outcome: 'updated', activeVersion: result.activeVersion }
      }
      return isWaitingLoftdUpdateDeferral(result.code)
        ? { outcome: 'deferred', code: result.code, reason: result.reason }
        : { outcome: 'failed', reason: result.reason }
    } catch (error) {
      // The host already runs this build; the brake's reason shows on its server status instead.
      if (error instanceof LoftdCrashLoopError) {
        return { outcome: 'skipped', reason: 'current' }
      }
      return { outcome: 'failed', reason: error instanceof Error ? error.message : String(error) }
    }
  })
}

type LoftdTarget = Parameters<typeof materializeLoftdArtifact>[0]

// Packaged templates cannot change during this session; avoid repeated hashing.
const bundledVersions = new Map<LoftdTarget, Promise<string | null>>()

/** This build's loftd version for `target`; null when the build bundles none for it. */
export function bundledManagedLoftdVersion(target: LoftdTarget): Promise<string | null> {
  let version = bundledVersions.get(target)
  if (!version) {
    version = materializeLoftdArtifact(target).then(readLocalFullVersion, (error: unknown) => {
      if (
        error instanceof LoftdHostUnsupportedError ||
        error instanceof LoftdArtifactsUnavailableError
      ) {
        return null
      }
      throw error
    })
    // A transient local failure must not stick for the session.
    version.catch(() => bundledVersions.delete(target))
    bundledVersions.set(target, version)
  }
  return version
}
