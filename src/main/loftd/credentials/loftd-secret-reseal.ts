// Re-seal credential files 1.7.x sealed under the legacy key derivation (step 1.8.0/secret-store).
import { existsSync, readFileSync } from 'node:fs'
import type { MigrationStep } from '../../legacy-migration/migration-runner'
import type { SecretStore } from '../../../shared/secure-storage/secret-store'
import { writeSecureFile } from '../../../shared/secure-storage/secure-file'
import {
  listPlaintextCredentialTargets,
  type PlaintextCredentialTarget
} from './loftd-plaintext-credential-migration'
import { isLegacyLoftdSealed } from './loftd-secret-sealing'
import { credentialEnvelopePrefixOf } from '../../credentials/credential-envelope-prefix'

type ReSealResult = { resealed: number; failed: number }

/** The sealed bytes a 1.7.x key opens, and how to write their replacement; null leaves the file. */
function legacySealedPayload(
  target: PlaintextCredentialTarget,
  original: Buffer
): { sealed: Buffer; reseal: boolean; encode: (next: Buffer) => Buffer } | null {
  if (target.envelopePrefix) {
    const text = original.toString('utf8')
    const prefix = credentialEnvelopePrefixOf(text, {
      ...target,
      envelopePrefix: target.envelopePrefix
    })
    const tag = `${target.envelopePrefix}encrypted:`
    if (prefix !== null && text.startsWith(`${prefix}encrypted:`)) {
      const sealed = Buffer.from(text.slice(`${prefix}encrypted:`.length), 'base64')
      const reseal = isLegacyLoftdSealed(sealed)
      // A 1.7.x prefix around another store's seal is renamed without opening the payload.
      return reseal || prefix !== target.envelopePrefix
        ? {
            sealed,
            reseal,
            encode: (next) => Buffer.from(`${tag}${next.toString('base64')}`, 'utf8')
          }
        : null
    }
  }
  return target.raw && isLegacyLoftdSealed(original)
    ? { sealed: original, reseal: true, encode: (next) => next }
    : null
}

function reSealTarget(store: SecretStore, target: PlaintextCredentialTarget): boolean {
  const original = readFileSync(target.path)
  const payload = legacySealedPayload(target, original)
  if (!payload) {
    return false
  }
  let next = payload.sealed
  if (payload.reseal) {
    const plainText = store.decryptString(payload.sealed)
    next = store.encryptString(plainText)
    if (isLegacyLoftdSealed(next) || store.decryptString(next) !== plainText) {
      throw new Error('re-sealed value did not read back')
    }
  }
  const published = writeSecureFile(target.path, payload.encode(next), {
    durable: true,
    // A concurrent save wins; the step runs again next start.
    shouldPublish: () => readFileSync(target.path).equals(original)
  })
  if (!published) {
    throw new Error('the file changed while it was being re-sealed')
  }
  return true
}

/** Never log credential contents; a failure leaves that file as it was. */
export function reSealLegacyCredentials(
  store: SecretStore,
  targets: readonly PlaintextCredentialTarget[],
  log: (message: string) => void
): ReSealResult {
  const result: ReSealResult = { resealed: 0, failed: 0 }
  for (const target of targets) {
    if (!existsSync(target.path)) {
      continue
    }
    try {
      if (reSealTarget(store, target)) {
        result.resealed += 1
      }
    } catch (error) {
      result.failed += 1
      log(
        `could not re-seal ${target.path}; left unchanged: ${
          error instanceof Error ? error.message : String(error)
        }`
      )
    }
  }
  return result
}

export type SecretStoreMigrationContext = {
  root: string
  log(message: string): void
  store: SecretStore
  targets?: readonly PlaintextCredentialTarget[]
}

export const SECRET_STORE_STEP: MigrationStep<SecretStoreMigrationContext> = {
  id: '1.8.0/secret-store',
  run({ store, targets, log }) {
    const result = reSealLegacyCredentials(store, targets ?? listPlaintextCredentialTargets(), log)
    if (result.resealed > 0) {
      log(`re-sealed ${result.resealed} credential file(s) under the Agent Loft key`)
    }
    if (result.failed > 0) {
      // Throwing leaves the step unrecorded so the next start retries the files left behind.
      throw new Error(`${result.failed} credential file(s) could not be re-sealed`)
    }
  }
}
