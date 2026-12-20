import { join } from 'node:path'
import { prepareLoftdSecretStore } from '../host-runtime/loftd-host-adapters'
import { LEGACY_DATA_FILE } from '../../../shared/legacy/orca-persisted-names'

export async function prepareLoftdSecretStoreAndMigrate(userDataPath: string): Promise<void> {
  const { getSecretStore } = await import('../../../shared/secure-storage/secret-store')
  const { reportSecretProtectionGap } = await import('../../host/secret-protection-report')
  const { migratePlaintextCredentials, loftdCredentialRoot } =
    await import('./loftd-plaintext-credential-migration')
  // Keep sealing keys outside disposable ORCA_USER_DATA roots.
  if (await prepareLoftdSecretStore(loftdCredentialRoot(), userDataPath)) {
    await migratePlaintextCredentials(getSecretStore())
  }
  reportSecretProtectionGap({ dataFile: join(userDataPath, LEGACY_DATA_FILE) })
}
