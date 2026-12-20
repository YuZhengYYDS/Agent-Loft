import process from 'node:process'
import { startBackendCore } from '../../backend/core-runtime'
import { resolveUserDataPath } from './loftd-app-paths'
import { prepareLoftdCliLauncher } from '../serve-startup/loftd-cli-launcher'
import { installLoftdHostAdapters, runLoftdQuitHandlers } from './loftd-host-adapters'
import { prepareLoftdSecretStoreAndMigrate } from '../credentials/loftd-secret-store-startup'
import type { LoftdHandle, LoftdOptions } from '../serve-startup/loftd-start-contract'
import { stampRuntimeSourceEnv } from '../../../shared/remote-runtime/host-catalog/runtime-source-env'
import { LOFT_SERVE_SUPERVISED_ENV } from '../../../shared/remote-runtime/serve-supervisor/serve-supervised-terminal-durability'
import { trackManagedProviderRelayOwnership } from '../../provider-relay/provider-relay-ownership'

/** Resolve after transport readiness publishes the desktop-compatible serve payload. */
export async function startLoftd(options: LoftdOptions = {}): Promise<LoftdHandle> {
  installLoftdHostAdapters()
  trackManagedProviderRelayOwnership()
  // Worker-row writers read the boot id synchronously; prime it before any worker starts.
  void import('../../system/system-boot').then(({ readSystemBootId }) => readSystemBootId())
  // Inherited terminal identity must not fence orcad’s CLI children to the launching desktop.
  stampRuntimeSourceEnv(process.env, null)
  const userDataPath = resolveUserDataPath()
  // Override inherited data roots so CLI-shared Codex homes resolve on this host.
  process.env.AGENT_LOFT_USER_DATA_PATH = process.env.ORCA_USER_DATA_PATH = userDataPath
  return startBackendCore({
    userDataPath,
    supervised:
      (process.env.AGENT_LOFT_SERVE_SUPERVISED ?? process.env[LOFT_SERVE_SUPERVISED_ENV]) === '1',
    options,
    prepareCliLauncher: prepareLoftdCliLauncher,
    prepareSecrets: prepareLoftdSecretStoreAndMigrate,
    runQuitHandlers: runLoftdQuitHandlers
  })
}
