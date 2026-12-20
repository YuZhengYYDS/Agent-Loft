import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes } from 'node:crypto'
import {
  LEGACY_SECRET_STORE_CHECK,
  LEGACY_SECRET_STORE_KEY_INFO
} from '../../../shared/legacy/orca-persisted-names'

// Leading NUL keeps sealed files distinguishable from legacy plaintext credentials.
const MAGIC = Buffer.from([0x00, 0x4f, 0x48, 0x02])
// 1.7.x sealed under a key derived with the legacy info; it stays readable until re-sealed.
const LEGACY_MAGIC = Buffer.from([0x00, 0x4f, 0x48, 0x01])
const IV_BYTES = 12
const TAG_BYTES = 16
const KEY_INFO = 'agent-loft-headless-secret-store/v2'
const CHECK = 'agent-loft-headless-secret-store/check'

export const LOFTD_MASTER_KEY_BYTES = 32

/** Sealing keys for one master: new writes use `key`; `legacyKey` only opens 1.7.x blobs. */
export type LoftdSealingKeys = { key: Buffer; legacyKey: Buffer }

/** Mix host binding into the key so a copied profile cannot unseal on another host. */
export function deriveLoftdSealingKeys(masterKey: Buffer, hostBinding: string): LoftdSealingKeys {
  const derive = (info: string): Buffer =>
    Buffer.from(hkdfSync('sha256', masterKey, hostBinding, info, LOFTD_MASTER_KEY_BYTES))
  return { key: derive(KEY_INFO), legacyKey: derive(LEGACY_SECRET_STORE_KEY_INFO) }
}

/** Detect wrong keys without needing a sealed credential sample. */
export function loftdSealingKeyCheck(keys: LoftdSealingKeys): string {
  return createHmac('sha256', keys.key).update(CHECK).digest('hex')
}

/** Records written by 1.7.x carry this check; they hold the same master key. */
export function legacyLoftdSealingKeyCheck(keys: LoftdSealingKeys): string {
  return createHmac('sha256', keys.legacyKey).update(LEGACY_SECRET_STORE_CHECK).digest('hex')
}

export function matchesLoftdSealingKeyCheck(keys: LoftdSealingKeys, check: string): boolean {
  return check === loftdSealingKeyCheck(keys) || check === legacyLoftdSealingKeyCheck(keys)
}

export function sealLoftdSecret(keys: LoftdSealingKeys, plainText: string): Buffer {
  const iv = randomBytes(IV_BYTES)
  const cipher = createCipheriv('aes-256-gcm', keys.key, iv)
  cipher.setAAD(MAGIC)
  const body = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()])
  return Buffer.concat([MAGIC, iv, cipher.getAuthTag(), body])
}

export function isLegacyLoftdSealed(sealed: Buffer): boolean {
  return (
    sealed.length >= LEGACY_MAGIC.length &&
    sealed.subarray(0, LEGACY_MAGIC.length).equals(LEGACY_MAGIC)
  )
}

export function openLoftdSecret(keys: LoftdSealingKeys, sealed: Buffer): string {
  const header = MAGIC.length + IV_BYTES + TAG_BYTES
  const magic = sealed.subarray(0, MAGIC.length)
  const legacy = magic.equals(LEGACY_MAGIC)
  if (sealed.length < header || (!legacy && !magic.equals(MAGIC))) {
    throw new Error('orcad_secret_not_sealed_by_this_host')
  }
  const decipher = createDecipheriv(
    'aes-256-gcm',
    legacy ? keys.legacyKey : keys.key,
    sealed.subarray(MAGIC.length, MAGIC.length + IV_BYTES)
  )
  decipher.setAAD(magic)
  decipher.setAuthTag(sealed.subarray(MAGIC.length + IV_BYTES, header))
  return Buffer.concat([decipher.update(sealed.subarray(header)), decipher.final()]).toString(
    'utf8'
  )
}
