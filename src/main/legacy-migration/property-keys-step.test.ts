import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  LEGACY_PERSISTED_PROPERTY_KEYS,
  LEGACY_PROFILE_STATE_DOMAINS
} from '../../shared/legacy/orca-persisted-names'
import { withRenamedKeys } from '../../shared/loft-property-keys'
import { encodePairingOffer } from '../../shared/remote-runtime/pairing/pairing'
import { addManagedLoftdEnvironment } from '../../shared/remote-runtime/host-store/runtime-environment-managed-loftd-operations'
import {
  getRuntimeEnvironmentSidecarPath,
  writeRuntimeEnvironmentSidecarEntry
} from '../../shared/remote-runtime/host-store/runtime-environment-sidecar'
import { listEnvironments } from '../../shared/remote-runtime/host-store/runtime-environment-store-operations'
import { readPersistedEnvironmentStore } from '../../shared/remote-runtime/host-store/runtime-environment-store-file'
import SyncDatabase from '../sqlite/sync-database'
import { createProfileStateTablesSql } from '../persistence/profile-state/database/profile-state-database-schema'
import {
  hashProfileStatePayload,
  validateProfileStateDocumentRow
} from '../persistence/profile-state/documents/profile-state-document-validation'
import { PROFILE_STATE_DATABASE_FILE, PROPERTY_KEYS_STEP } from './property-keys-step'

const dirs: string[] = []
afterEach(() => {
  vi.restoreAllMocks()
  for (const dir of dirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true })
  }
})

function userData(): string {
  const dir = mkdtempSync(join(tmpdir(), 'loft-property-keys-'))
  dirs.push(dir)
  return dir
}

const legacyKeys = new Map(Object.entries(LEGACY_PERSISTED_PROPERTY_KEYS))
const run = (root: string) => PROPERTY_KEYS_STEP.run({ root, log: () => {} })

/** Rewrites a file the way 1.7.1 wrote it: every renamed key under its 1.7.x name. */
function writeAs171(path: string): void {
  const current: unknown = JSON.parse(readFileSync(path, 'utf8'))
  writeFileSync(path, JSON.stringify(withRenamedKeys(current, legacyKeys)))
}

describe('1.8.0/property-keys', () => {
  it('keeps a 1.7.1 managed server deployment through the first sidecar write', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const root = userData()
    const tunnel = {
      sshTargetId: 'target',
      sshTargetGeneration: 3,
      localPort: 41000,
      remotePort: 46123
    }
    const offer = {
      v: 2 as const,
      endpoint: 'ws://127.0.0.1:41000/runtime',
      publicKeyB64: Buffer.alloc(32, 1).toString('base64'),
      deviceToken: 'device-token',
      pairedDeviceId: 'paired-client'
    }
    addManagedLoftdEnvironment(root, {
      id: 'managed',
      name: 'Managed',
      pairingCode: encodePairingOffer(offer),
      loftdDeployment: tunnel,
      now: 100
    })
    const sidecar = getRuntimeEnvironmentSidecarPath(root)
    writeAs171(sidecar)
    expect(readFileSync(sidecar, 'utf8')).toContain(LEGACY_PERSISTED_PROPERTY_KEYS.loftdDeployment)

    run(root)
    // Any sidecar write re-parses every entry and drops keys it does not know.
    const environments = readPersistedEnvironmentStore(root).environments
    const managed = environments.find((environment) => environment.id === 'managed')!
    writeRuntimeEnvironmentSidecarEntry(root, environments, { ...managed, id: 'gone' }, null)

    const listed = listEnvironments(root).find((environment) => environment.id === 'managed')
    expect(listed?.loftdDeployment).toEqual(tunnel)
    expect(readFileSync(sidecar, 'utf8')).not.toContain(
      LEGACY_PERSISTED_PROPERTY_KEYS.loftdDeployment
    )
  })

  it('renames 1.7.1 profile state keys and domains with valid hashes, once', () => {
    const root = userData()
    const path = join(root, PROFILE_STATE_DATABASE_FILE)
    const fence = { runtimeId: 'runtime', generation: 2 }
    const sshTargets = [
      {
        id: 'target',
        [LEGACY_PERSISTED_PROPERTY_KEYS.loftdFence]: fence,
        [LEGACY_PERSISTED_PROPERTY_KEYS.loftdProvisioning]: { state: 'ready' },
        label: LEGACY_PERSISTED_PROPERTY_KEYS.loftdFence
      }
    ]
    const receipts = { receipts: [{ id: 'r' }] }
    const db = new SyncDatabase(path)
    db.exec(createProfileStateTablesSql())
    const insert = db.prepare('INSERT INTO profile_state_documents VALUES (?, ?, 1, 1, 1, ?)')
    for (const [domain, value] of [
      ['sshTargets', sshTargets],
      [LEGACY_PROFILE_STATE_DOMAINS.loftdMigrationImportReceipts, receipts]
    ] as const) {
      const payload = JSON.stringify(value)
      insert.run(domain, payload, hashProfileStatePayload(payload))
    }
    db.close()

    run(root)
    const rows = () => {
      const reader = new SyncDatabase(path)
      try {
        return reader.prepare('SELECT * FROM profile_state_documents ORDER BY domain').all()
      } finally {
        reader.close()
      }
    }
    const migrated = rows().map((row) =>
      validateProfileStateDocumentRow(row, { retainParsedValue: true })
    )
    expect(migrated.map((row) => [row.domain, row.value])).toEqual([
      ['loftdMigrationImportReceipts', receipts],
      [
        'sshTargets',
        [
          {
            id: 'target',
            loftdFence: fence,
            loftdProvisioning: { state: 'ready' },
            label: LEGACY_PERSISTED_PROPERTY_KEYS.loftdFence
          }
        ]
      ]
    ])
    const before = rows()
    run(root)
    expect(rows()).toEqual(before)
  })
})
