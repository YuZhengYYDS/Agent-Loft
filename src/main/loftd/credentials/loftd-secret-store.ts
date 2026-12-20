// Always report available to prevent plaintext fallback; throw on seal/unseal when the key is unavailable.
import type { SecretStore } from '../../../shared/secure-storage/secret-store'
import { sweepStaleRecordStaging } from './loftd-secret-key-record'
import {
  loftdSecretStatePath,
  resolveState,
  type LoftdSecretStorePrepareOptions,
  type StoreState
} from './loftd-secret-key-resolution'
import { openLoftdSecret, sealLoftdSecret, type LoftdSealingKeys } from './loftd-secret-sealing'
import { describeLoftdHostKeyGap } from './loftd-secret-protection-gap'

export type LoftdSecretStore = SecretStore & {
  prepare(options: LoftdSecretStorePrepareOptions): Promise<boolean>
}

export function createLoftdSecretStore(
  log: (message: string) => void = (message) => console.warn(message)
): LoftdSecretStore {
  let state: StoreState = { kind: 'pending' }
  const readyKey = (): LoftdSealingKeys => {
    if (state.kind === 'ready') {
      return state.keys
    }
    throw new Error(
      state.kind === 'unavailable'
        ? state.message
        : 'orcad_secret_store_not_prepared — the headless secret store has not loaded its key yet'
    )
  }
  return {
    isEncryptionAvailable: () => state.kind !== 'plaintext',
    encryptString: (plainText) => sealLoftdSecret(readyKey(), plainText),
    decryptString: (cipher) => openLoftdSecret(readyKey(), cipher),
    describeProtectionGap: () => {
      switch (state.kind) {
        case 'ready':
          return state.gap
        case 'unavailable':
          return state.message
        case 'plaintext':
          return state.reason
        case 'pending':
          return "Agent Loft's headless server has not loaded its credential key yet."
      }
    },
    describeSealing: () => {
      switch (state.kind) {
        case 'ready':
          return { kind: 'host-key', warning: state.gap ?? describeLoftdHostKeyGap(false) }
        case 'unavailable':
          return { kind: 'none', reason: state.message }
        case 'plaintext':
          return { kind: 'none', reason: state.reason }
        case 'pending':
          return {
            kind: 'none',
            reason: "Agent Loft's headless server has not loaded its credential key yet."
          }
      }
    },
    async prepare(next) {
      sweepStaleRecordStaging(loftdSecretStatePath(next))
      state = await resolveState(next, log)
      return state.kind === 'ready'
    }
  }
}
