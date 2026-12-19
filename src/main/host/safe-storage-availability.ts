export { guardedSafeStorage } from './local-vault'
export function safeStorageWithheldReason(): string | null { return null }
export class SafeStorageWithheldError extends Error {}
export function withholdSafeStorage(_reason: string): void {
  throw new SafeStorageWithheldError('secrets_unavailable: local vault')
}
