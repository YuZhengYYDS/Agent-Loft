import { join } from 'node:path'
import { prepareOrcadSecretStore } from '../host-runtime/loftd-host-adapters'
import { LEGACY_DATA_FILE } from '../../../shared/legacy/orca-persisted-names'

export async function prepareOrcadSecretStoreAndMigrate(userDataPath: string): Promise<void> {
  const { getSecretStore } = await import('../../../shared/secure-storage/secret-store')
  const { reportSecretProtectionGap } = await import('../../host/secret-protection-report')
  const { migratePlaintextCredentials, orcadCredentialRoot } =
    await import('./loftd-plaintext-credential-migration')
  // Keep sealing keys outside disposable ORCA_USER_DATA roots.
  if (await prepareOrcadSecretStore(orcadCredentialRoot(), userDataPath)) {
    await migratePlaintextCredentials(getSecretStore())
  }
  reportSecretProtectionGap({ dataFile: join(userDataPath, LEGACY_DATA_FILE) })
}
