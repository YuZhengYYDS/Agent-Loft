import type { SecretStore } from '../../../shared/secure-storage/secret-store'
import { runLegacyMigrations } from '../../legacy-migration/migration-runner'
import { isLegacyServerDataRoot } from '../../legacy-migration/server-data-root-names'
import { PRODUCT_VERSION } from '../../../shared/loft-build'
import {
  migratePlaintextCredentials,
  type PlaintextCredentialTarget
} from './loftd-plaintext-credential-migration'
import { SECRET_STORE_STEP } from './loftd-secret-reseal'

type LoftdCredentialSealing = {
  store: SecretStore
  /** Where the sealing key and the step record live. */
  root: string
  userDataPath: string
  plaintextTargets: readonly PlaintextCredentialTarget[]
  resealTargets: readonly PlaintextCredentialTarget[]
}

export async function sealLoftdCredentials(input: LoftdCredentialSealing): Promise<void> {
  // A server verified on a 1.7.x root may be rejected; 1.7.x cannot open what it would seal.
  if (isLegacyServerDataRoot(input.userDataPath)) {
    return
  }
  await migratePlaintextCredentials(input.store, input.plaintextTargets)
  // Needs the loaded key, so it runs here rather than with the other startup steps.
  runLegacyMigrations({
    root: input.root,
    appVersion: PRODUCT_VERSION,
    steps: [SECRET_STORE_STEP],
    context: { store: input.store, targets: [...input.resealTargets] },
    caller: 'loftd'
  })
}
