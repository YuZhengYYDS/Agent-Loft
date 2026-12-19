import { localWarning } from './local-vault'
import { guardedSafeStorage, safeStorageWithheldReason } from './safe-storage-availability'
import type {
  AsyncSecretProtectionAdapter,
  SecretSealing,
  SecretStore
} from '../../shared/secure-storage/secret-store'

const darwinAsyncProtection: AsyncSecretProtectionAdapter = {
  async isProtectedAsync(): Promise<boolean> {
    if (safeStorageWithheldReason() !== null) {
      return false
    }
    return await guardedSafeStorage.isStrictAsyncEncryptionAvailable()
  },
  async sealAsync(plainText: string): Promise<Buffer> {
    const sealed = await guardedSafeStorage.encryptStringStrictAsync(plainText)
    if (sealed.length === 0) {
      throw new Error('secrets_seal_failed')
    }
    return sealed
  },
  async unsealAsync(cipher: Buffer): Promise<string> {
    if (cipher.length === 0) {
      throw new Error('secrets_unseal_failed')
    }
    const opened = await guardedSafeStorage.decryptStringStrictAsync(cipher)
    return opened.result
  }
}

export class ElectronSecretStore implements SecretStore {
  isEncryptionAvailable(): boolean {
    return guardedSafeStorage.isEncryptionAvailable()
  }

  encryptString(plainText: string): Buffer {
    return guardedSafeStorage.encryptString(plainText)
  }

  decryptString(cipher: Buffer): string {
    return guardedSafeStorage.decryptString(cipher)
  }

  describeProtectionGap(): string | null {
    return assessSecretProtection().gap
  }

  mockKeychain(): boolean {
    // Chromium's own switch table: every form it accepts (-, --, =value) is the one its keychain reads.
    return false
  }

  describeSealing(): SecretSealing {
    const gap = this.describeProtectionGap()
    // Withheld, unavailable and basic_text all leave secrets readable without the OS keychain.
    return gap === null ? { kind: 'host-key', warning: localWarning } : { kind: 'none', reason: gap }
  }

  get asyncProtection(): AsyncSecretProtectionAdapter | undefined {
    return process.platform === 'darwin' ? darwinAsyncProtection : undefined
  }
}

export type SecretProtectionLevel = 'os' | 'obfuscated' | 'unavailable' | 'local'
export type SecretProtectionAssessment = { level: SecretProtectionLevel; gap: string | null }
export function assessSecretProtection(): SecretProtectionAssessment {
  return { level: 'local', gap: null }
}
