import { createCipheriv, createHmac, hkdfSync, randomBytes } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  LEGACY_MACHINE_DIR_PREFIX,
  LEGACY_MINIMAX_API_KEY_ENVELOPE,
  LEGACY_SECRET_STORE_CHECK,
  LEGACY_SECRET_STORE_KEY_INFO
} from '../../../shared/legacy/orca-persisted-names'
import type { SecretStore } from '../../../shared/secure-storage/secret-store'
import { runLegacyMigrations } from '../../legacy-migration/migration-runner'
import { loftdSecretStateFileName } from './loftd-secret-key-record'
import { SECRET_STORE_STEP, type SecretStoreMigrationContext } from './loftd-secret-reseal'
import { createLoftdSecretStore } from './loftd-secret-store'
import { sealLoftdCredentials } from './loftd-credential-sealing'
import { LOFT_MACHINE_DIR_PREFIX } from '../../../shared/loft-persisted-names'

const MACHINE = '0123456789abcdef0123456789abcdef'
const master = randomBytes(32)
const legacyKey = Buffer.from(hkdfSync('sha256', master, MACHINE, LEGACY_SECRET_STORE_KEY_INFO, 32))

// What 1.7.x wrote: the v1 header, sealed under the legacy key derivation.
function sealAs171(plainText: string): Buffer {
  const magic = Buffer.from([0x00, 0x4f, 0x48, 0x01])
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', legacyKey, iv)
  cipher.setAAD(magic)
  const body = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()])
  return Buffer.concat([magic, iv, cipher.getAuthTag(), body])
}

describe('1.8.0/secret-store', () => {
  let dir: string
  let store: SecretStore
  let tokenPath: string
  let envelopePath: string
  const tag = `${LEGACY_MINIMAX_API_KEY_ENVELOPE}encrypted:`

  const run = (context: Omit<SecretStoreMigrationContext, 'root' | 'log'>) =>
    runLegacyMigrations<SecretStoreMigrationContext>({
      root: dir,
      appVersion: '1.8.0',
      steps: [SECRET_STORE_STEP],
      context,
      caller: 'loftd'
    })
  const targets = () => [
    { path: tokenPath, raw: true },
    { path: envelopePath, envelopePrefix: LEGACY_MINIMAX_API_KEY_ENVELOPE }
  ]

  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), 'loftd-secret-reseal-'))
    writeFileSync(
      join(dir, loftdSecretStateFileName(MACHINE)),
      JSON.stringify({
        version: 1,
        backend: 'host-file',
        key: master.toString('base64'),
        hostBound: true,
        check: createHmac('sha256', legacyKey).update(LEGACY_SECRET_STORE_CHECK).digest('hex')
      }),
      { mode: 0o600 }
    )
    tokenPath = join(dir, 'linear-token.enc')
    envelopePath = join(dir, 'minimax-api-key.enc')
    writeFileSync(tokenPath, sealAs171('lin_api_secret'))
    writeFileSync(envelopePath, `${tag}${sealAs171('mm-key').toString('base64')}`)
    const loftd = createLoftdSecretStore(() => {})
    expect(
      await loftd.prepare({
        keyDir: dir,
        platform: 'linux',
        env: {},
        legacyKeyring: null,
        machineIdentity: () => MACHINE
      })
    ).toBe(true)
    store = loftd
  })

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true })
  })

  it('re-seals 1.7.x files under the new key, readable, and a second run changes nothing', () => {
    expect(store.decryptString(readFileSync(tokenPath))).toBe('lin_api_secret')

    expect(run({ store, targets: targets() }).ran).toEqual(['1.8.0/secret-store'])
    const token = readFileSync(tokenPath)
    const envelope = readFileSync(envelopePath, 'utf8')
    expect(token.subarray(0, 4)).toEqual(Buffer.from([0x00, 0x4f, 0x48, 0x02]))
    expect(store.decryptString(token)).toBe('lin_api_secret')
    expect(envelope.startsWith(tag)).toBe(true)
    expect(store.decryptString(Buffer.from(envelope.slice(tag.length), 'base64'))).toBe('mm-key')

    expect(run({ store, targets: targets() }).ran).toEqual([])
    expect(SECRET_STORE_STEP.run({ root: dir, log: () => {}, store, targets: targets() })).toBe(
      undefined
    )
    expect(readFileSync(tokenPath)).toEqual(token)
    expect(readFileSync(envelopePath, 'utf8')).toBe(envelope)
  })

  it('leaves credentials as 1.7.x sealed them while the server runs on a 1.7.x data root', async () => {
    const plainPath = join(dir, 'openai-key.enc')
    writeFileSync(plainPath, 'sk-plain')
    const before = [readFileSync(tokenPath), readFileSync(envelopePath), readFileSync(plainPath)]
    const seal = (dataRoot: string) =>
      sealLoftdCredentials({
        store,
        root: dir,
        userDataPath: join(dir, dataRoot),
        plaintextTargets: [{ path: plainPath, raw: true }],
        resealTargets: targets()
      })

    // A shared home: the data root is a machine root, the credentials live in the profile state.
    await seal(`${LEGACY_MACHINE_DIR_PREFIX}0123abcd`)
    expect([readFileSync(tokenPath), readFileSync(envelopePath), readFileSync(plainPath)]).toEqual(
      before
    )

    await seal(`${LOFT_MACHINE_DIR_PREFIX}0123abcd`)
    expect(readFileSync(tokenPath)).not.toEqual(before[0])
    expect(readFileSync(plainPath)).not.toEqual(before[2])
    expect(store.decryptString(readFileSync(plainPath))).toBe('sk-plain')
  })

  it('leaves a file it could not re-seal as it was, and finishes on the next start', () => {
    let seals = 0
    const failing: SecretStore = {
      ...store,
      encryptString: (plainText) => {
        seals += 1
        if (seals === 2) {
          throw new Error('crashed mid-step')
        }
        return store.encryptString(plainText)
      }
    }
    const before = readFileSync(envelopePath, 'utf8')

    const first = run({ store: failing, targets: targets() })
    expect(first.failed.map((failure) => failure.id)).toEqual(['1.8.0/secret-store'])
    expect(readFileSync(envelopePath, 'utf8')).toBe(before)
    expect(store.decryptString(readFileSync(tokenPath))).toBe('lin_api_secret')

    expect(run({ store, targets: targets() }).ran).toEqual(['1.8.0/secret-store'])
    const envelope = readFileSync(envelopePath, 'utf8')
    expect(envelope).not.toBe(before)
    expect(store.decryptString(Buffer.from(envelope.slice(tag.length), 'base64'))).toBe('mm-key')
  })
})
