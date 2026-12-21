import { join } from 'node:path'
import { prepareLoftdSecretStore } from '../host-runtime/loftd-host-adapters'
import { LEGACY_DATA_FILE } from '../../../shared/legacy/orca-persisted-names'

export async function prepareLoftdSecretStoreAndMigrate(userDataPath: string): Promise<void> {
  const { getSecretStore } = await import('../../../shared/secure-storage/secret-store')
  const { reportSecretProtectionGap } = await import('../../host/secret-protection-report')
  const { listPlaintextCredentialTargets, loftdCredentialRoot } =
    await import('./loftd-plaintext-credential-migration')
  const { MCP_SERVER_SET_KEY_SECRET_FILE } =
    await import('../../mcp-servers/mcp-server-set-key-secret')
  const { sealLoftdCredentials } = await import('./loftd-credential-sealing')
  // Keep sealing keys outside disposable AGENT_LOFT_USER_DATA roots.
  const root = loftdCredentialRoot()
  if (await prepareLoftdSecretStore(root, userDataPath)) {
    const plaintextTargets = listPlaintextCredentialTargets()
    await sealLoftdCredentials({
      store: getSecretStore(),
      root,
      userDataPath,
      plaintextTargets,
      resealTargets: [
        ...plaintextTargets,
        // Sealed once and never rewritten, so it would otherwise stay v1 for good.
        { path: join(userDataPath, MCP_SERVER_SET_KEY_SECRET_FILE), raw: true }
      ]
    })
  }
  reportSecretProtectionGap({ dataFile: join(userDataPath, LEGACY_DATA_FILE) })
}
