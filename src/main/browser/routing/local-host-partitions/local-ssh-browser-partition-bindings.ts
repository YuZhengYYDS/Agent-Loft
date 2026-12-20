import { sshExecutionHostStorageIdentity } from '../identity/browser-execution-host-storage-identity'
import {
  deriveBrowserRoutePartition,
  deriveLocalSshBrowserRoutePartitionStorageScope,
  findLegacyBrowserRoutePartition
} from '../partitions/browser-route-identity'
import {
  activeBrowserRoutePartitionLoftProfileId,
  currentBrowserRoutePartitionBindingStore
} from '../partitions/browser-route-partition-binding-runtime'
import { isBrowserRoutePartitionRetainedByAnyOwner } from '../partitions/browser-route-partition-retention'
import { releaseEvictedBrowserRoutePartitionStorage } from '../partitions/browser-route-partition-storage-dependencies'
import { browserSessionRegistry } from '../../sessions/profiles/browser-session-registry'
import { LOCAL_SSH_BROWSER_IDENTITY_TAG } from '../identity/browser-route-identity-tags'

const AUTHORITY_CONNECTION_IDENTITY_TAG = LOCAL_SSH_BROWSER_IDENTITY_TAG
const AUTHORITY_CONNECTION_IDENTITY_VERSION = 1

// Keep the identity stable across restarts to preserve cookies.
export function localSshBrowserAuthorityConnectionIdentity(loftProfileId: string): string {
  return JSON.stringify([
    AUTHORITY_CONNECTION_IDENTITY_TAG,
    AUTHORITY_CONNECTION_IDENTITY_VERSION,
    loftProfileId
  ])
}

/** The jar a page or import already bound for this target and profile; null when none has. */
export function boundLocalSshBrowserPartition(
  targetId: string,
  browserProfileId: string
): string | null {
  const loftProfileId = activeBrowserRoutePartitionLoftProfileId()
  if (!loftProfileId) {
    return null
  }
  const derived = deriveLocalSshBrowserPartition(loftProfileId, targetId, browserProfileId)
  const persisted = currentBrowserRoutePartitionBindingStore().get(derived.partition)
  if (persisted === null) {
    return null
  }
  if (persisted !== derived.bindingFingerprint) {
    throw new Error('browser_route_partition_binding_conflict')
  }
  return derived.partition
}

/** The jars these hosts' pages of one profile have bound; reads the binding file once for all hosts. */
export function boundLocalSshBrowserPartitionsForProfile(
  targetIds: readonly string[],
  browserProfileId: string
): string[] {
  const loftProfileId = activeBrowserRoutePartitionLoftProfileId()
  if (!loftProfileId || targetIds.length === 0) {
    return []
  }
  const bindings = currentBrowserRoutePartitionBindingStore().listBindings()
  const fingerprintOf = (partition: string): string | null =>
    bindings.get(partition)?.fingerprint ?? null
  return targetIds.flatMap((targetId) => {
    const derived = deriveLocalSshBrowserPartition(
      loftProfileId,
      targetId,
      browserProfileId,
      fingerprintOf
    )
    // A different fingerprint is another identity's jar.
    return bindings.get(derived.partition)?.fingerprint === derived.bindingFingerprint
      ? [derived.partition]
      : []
  })
}

/** Binds the jar this target's pages of this profile will use, so Settings can fill it before any page opens. */
export function bindLocalSshBrowserPartition(targetId: string, browserProfileId: string): string {
  const loftProfileId = activeBrowserRoutePartitionLoftProfileId()
  if (!loftProfileId) {
    throw new Error('browser_local_route_profile_unavailable')
  }
  browserSessionRegistry.requireRouteBrowserProfile(browserProfileId)
  return bindLocalSshBrowserPartitionFor(loftProfileId, targetId, browserProfileId).partition
}

export function bindLocalSshBrowserPartitionFor(
  loftProfileId: string,
  targetId: string,
  browserProfileId: string
): ReturnType<typeof deriveBrowserRoutePartition> {
  const bindings = currentBrowserRoutePartitionBindingStore({
    isPartitionRetained: isBrowserRoutePartitionRetainedByAnyOwner
  })
  const derived = deriveLocalSshBrowserPartition(loftProfileId, targetId, browserProfileId, (p) =>
    bindings.get(p)
  )
  const persistedFingerprint = bindings.get(derived.partition)
  if (persistedFingerprint === null) {
    const evicted = bindings.set(
      derived.partition,
      derived.bindingFingerprint,
      deriveLocalSshBrowserRoutePartitionStorageScope({ loftProfileId, targetId })
    )
    if (evicted.length > 0) {
      void releaseEvictedBrowserRoutePartitionStorage(
        evicted,
        isBrowserRoutePartitionRetainedByAnyOwner
      )
    }
  } else if (persistedFingerprint !== derived.bindingFingerprint) {
    throw new Error('browser_route_partition_binding_conflict')
  } else {
    bindings.touch(derived.partition)
  }
  return derived
}

/** The jar's name: the current derivation, or the 1.7.x one while only that jar is bound. */
export function deriveLocalSshBrowserPartition(
  loftProfileId: string,
  targetId: string,
  browserProfileId: string,
  fingerprintOf: (partition: string) => string | null = (partition) =>
    currentBrowserRoutePartitionBindingStore().get(partition)
): ReturnType<typeof deriveBrowserRoutePartition> {
  const identity = {
    loftProfileId,
    browserProfileId,
    authorityConnectionIdentity: localSshBrowserAuthorityConnectionIdentity(loftProfileId),
    executionHostIdentity: sshExecutionHostStorageIdentity(targetId)
  }
  const derived = deriveBrowserRoutePartition(identity)
  if (fingerprintOf(derived.partition) !== null) {
    return derived
  }
  return findLegacyBrowserRoutePartition(identity, fingerprintOf) ?? derived
}
