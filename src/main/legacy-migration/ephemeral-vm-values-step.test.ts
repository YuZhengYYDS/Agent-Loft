import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  LEGACY_EPHEMERAL_VM_CHECKOUT_MODE,
  LEGACY_EPHEMERAL_VM_CONNECTION_TYPE
} from '../../shared/legacy/orca-persisted-names'
import { PROFILE_FILE_NAMES } from '../../shared/loft-persisted-names'
import { listEphemeralVmRuntimes } from '../../shared/remote-runtime/ephemeral-vm-store/ephemeral-vm-runtime-store'
import { EPHEMERAL_VM_VALUES_STEP } from './ephemeral-vm-values-step'

const dirs: string[] = []
afterEach(() => {
  for (const dir of dirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true })
  }
})

const recipe = { id: 'box', name: 'Box', create: './create.sh', destroy: './destroy.sh' }
const base = { recipeId: 'box', status: 'running', cleanupStatus: 'not_started', updatedAt: 2 }

/** The three runtime files as 1.7.1 wrote them: main (rollback shape), write-ahead and features. */
function legacyProfile(): string {
  const userData = mkdtempSync(join(tmpdir(), 'loft-vm-values-'))
  dirs.push(userData)
  const write = (file: string, value: unknown) =>
    writeFileSync(join(userData, file), JSON.stringify(value), { mode: 0o600 })
  write(PROFILE_FILE_NAMES.ephemeralVmRuntimes, {
    version: 1,
    runtimes: [
      {
        ...base,
        id: 'served',
        createdAt: 1,
        recipe,
        connectionMode: LEGACY_EPHEMERAL_VM_CONNECTION_TYPE,
        recipeResult: {
          schemaVersion: 1,
          connection: {
            type: LEGACY_EPHEMERAL_VM_CONNECTION_TYPE,
            pairingCode: 'pairing-code',
            projectRoot: '/work'
          },
          userData: { type: LEGACY_EPHEMERAL_VM_CONNECTION_TYPE }
        }
      }
    ]
  })
  write(PROFILE_FILE_NAMES.ephemeralVmRuntimesWal, {
    version: 1,
    runtimes: [
      {
        ...base,
        id: 'pending',
        createdAt: 3,
        status: 'provisioning',
        recipe: { ...recipe, checkoutMode: LEGACY_EPHEMERAL_VM_CHECKOUT_MODE }
      }
    ]
  })
  write(PROFILE_FILE_NAMES.ephemeralVmRuntimeFeatures, {
    version: 1,
    records: [
      {
        id: 'served',
        recipeId: 'box',
        createdAt: 1,
        recipeCheckoutMode: LEGACY_EPHEMERAL_VM_CHECKOUT_MODE
      }
    ]
  })
  return userData
}

const snapshot = (userData: string) =>
  [
    PROFILE_FILE_NAMES.ephemeralVmRuntimes,
    PROFILE_FILE_NAMES.ephemeralVmRuntimesWal,
    PROFILE_FILE_NAMES.ephemeralVmRuntimeFeatures
  ].map((file) => readFileSync(join(userData, file), 'utf8'))

describe('1.8.0/ephemeral-vm-values', () => {
  it('lets 1.8.0 read every 1.7.1 runtime under the new values, once', () => {
    const userData = legacyProfile()
    const run = () => EPHEMERAL_VM_VALUES_STEP.run({ root: userData, log: () => {} })

    run()
    const runtimes = listEphemeralVmRuntimes(userData)
    const served = runtimes.find((entry) => entry.id === 'served')
    const pending = runtimes.find((entry) => entry.id === 'pending')
    expect(served?.connectionMode).toBe('loft-server')
    expect(served?.recipe?.checkoutMode).toBe('loft-worktree')
    expect(served?.recipeResult).toEqual({
      schemaVersion: 1,
      connection: { type: 'loft-server', pairingCode: 'pairing-code', projectRoot: '/work' },
      // A recipe's own data is left as it wrote it.
      userData: { type: LEGACY_EPHEMERAL_VM_CONNECTION_TYPE }
    })
    expect(pending?.recipe?.checkoutMode).toBe('loft-worktree')

    const migrated = snapshot(userData)
    run()
    expect(snapshot(userData)).toEqual(migrated)
  })
})
