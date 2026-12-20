import { join } from 'node:path'
import { prepareLoftdSecretStore } from '../host-runtime/loftd-host-adapters'
import { LEGACY_DATA_FILE } from '../../../shared/legacy/orca-persisted-names'
import { PRODUCT_VERSION } from '../../../shared/loft-build'

export async function prepareLoftdSecretStoreAndMigrate(userDataPath: string): Promise<void> {
  const { getSecretStore } = await import('../../../shared/secure-storage/secret-store')
  const { reportSecretProtectionGap } = await import('../../host/secret-protection-report')
  const { listPlaintextCredentialTargets, migratePlaintextCredentials, loftdCredentialRoot } =
    await import('./loftd-plaintext-credential-migration')
  const { MCP_SERVER_SET_KEY_SECRET_FILE } =
    await import('../../mcp-servers/mcp-server-set-key-secret')
  const { runLegacyMigrations } = await import('../../legacy-migration/migration-runner')
  const { SECRET_STORE_STEP } = await import('./loftd-secret-reseal')
  // Keep sealing keys outside disposable ORCA_USER_DATA roots.
  const root = loftdCredentialRoot()
  if (await prepareLoftdSecretStore(root, userDataPath)) {
    const store = getSecretStore()
    await migratePlaintextCredentials(store)
    // Needs the loaded key, so it runs here rather than with the other startup steps.
    runLegacyMigrations({
      root,
      appVersion: PRODUCT_VERSION,
      steps: [SECRET_STORE_STEP],
      context: {
        store,
        targets: [
          ...listPlaintextCredentialTargets(),
          // Sealed once and never rewritten, so it would otherwise stay v1 for good.
          { path: join(userDataPath, MCP_SERVER_SET_KEY_SECRET_FILE), raw: true }
        ]
      },
      caller: 'loftd'
    })
  }
  reportSecretProtectionGap({ dataFile: join(userDataPath, LEGACY_DATA_FILE) })
}
