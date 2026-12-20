import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

// A 1.7.x login lives in a jar whose name, fingerprint and scope use the 1.7.x domains and tags.
const state = vi.hoisted(() => ({ root: '', environments: [] as { id: string }[] }))
vi.mock('electron', () => ({ app: { getPath: () => state.root } }))
vi.mock('../../../../shared/remote-runtime/host-store/runtime-environment-store', () => ({
  listEnvironments: async () => state.environments
}))
vi.mock('../../../ipc/runtime-environments/catalog/runtime-environment-registry-root', () => ({
  getRuntimeEnvironmentRegistryRoot: () => state.root
}))
vi.mock('./browser-route-partition-retention', () => ({
  isBrowserRoutePartitionRetainedByAnyOwner: () => false
}))
vi.mock('./browser-route-partition-storage-dependencies', async () => {
  const runtime = await import('./browser-route-partition-binding-runtime')
  return {
    browserRoutePartitionStorageDependencies: () => ({
      bindings: runtime.currentBrowserRoutePartitionBindingStore(),
      partitionDataRoot: join(state.root, 'Partitions'),
      isPartitionLive: () => false,
      clearPartitionStorage: async () => {},
      removePartitionDirectory: async () => {}
    })
  }
})

import { browserAuthorityExecutionHostStorageIdentity } from '../identity/browser-execution-host-storage-identity'
import {
  deriveBrowserRoutePartition,
  deriveBrowserRoutePartitionStorageScope,
  legacyBrowserRoutePartitionIdentity
} from './browser-route-identity'
import {
  configureBrowserRoutePartitionBindingsForLoftProfile,
  currentBrowserRoutePartitionBindingStore
} from './browser-route-partition-binding-runtime'
import { resolveBrowserRoutePartitionBinding } from './browser-route-partition-migration'
import {
  clearBrowserRoutePartitionStorageForEnvironment,
  collectOrphanedBrowserRoutePartitionStorage
} from './browser-route-partition-storage-runtime'

const loftProfileId = 'profile-1'
const environmentId = 'env-1'

beforeEach(() => {
  state.root = mkdtempSync(join(tmpdir(), 'route-legacy-scope-'))
  state.environments = [{ id: environmentId }]
  configureBrowserRoutePartitionBindingsForLoftProfile({
    loftProfileId,
    profileDirectory: state.root
  })
})
afterEach(() => {
  rmSync(state.root, { recursive: true, force: true })
})

/** The binding a 1.7.x paired-runtime page left, as 1.7.x derived and scoped it. */
function seed171Binding() {
  const scope = deriveBrowserRoutePartitionStorageScope({ loftProfileId, environmentId })
  const identity = {
    loftProfileId,
    browserProfileId: 'default',
    authorityConnectionIdentity: 'paired-runtime:authority',
    executionHostIdentity: browserAuthorityExecutionHostStorageIdentity(scope)
  }
  const legacyScope = deriveBrowserRoutePartitionStorageScope(
    { loftProfileId, environmentId },
    'legacy'
  )
  const legacy = deriveBrowserRoutePartition(
    legacyBrowserRoutePartitionIdentity(identity),
    'legacy'
  )
  currentBrowserRoutePartitionBindingStore().set(
    legacy.partition,
    legacy.bindingFingerprint,
    legacyScope
  )
  return { identity, scope, legacy, legacyScope }
}

it('opens the 1.7.x jar as stored instead of binding a new one', () => {
  const { identity, scope, legacy, legacyScope } = seed171Binding()
  const bindings = currentBrowserRoutePartitionBindingStore()
  const resolved = resolveBrowserRoutePartitionBinding({
    bindings,
    identity,
    legacyIdentity: null,
    storageScope: scope
  })
  expect(resolved).toEqual(legacy)
  expect(bindings.listBindings().get(legacy.partition)).toMatchObject({
    fingerprint: legacy.bindingFingerprint,
    storageScope: legacyScope
  })
})

it('orphan collection keeps a 1.7.x binding while its environment exists', async () => {
  const { legacy } = seed171Binding()
  expect(await collectOrphanedBrowserRoutePartitionStorage(() => [])).toEqual([])
  expect(currentBrowserRoutePartitionBindingStore().get(legacy.partition)).not.toBeNull()
})

it('removing the environment clears its 1.7.x binding', async () => {
  const { legacy } = seed171Binding()
  const cleared = await clearBrowserRoutePartitionStorageForEnvironment(environmentId)
  expect(cleared.clearedPartitions).toEqual([legacy.partition])
  expect(currentBrowserRoutePartitionBindingStore().get(legacy.partition)).toBeNull()
})
