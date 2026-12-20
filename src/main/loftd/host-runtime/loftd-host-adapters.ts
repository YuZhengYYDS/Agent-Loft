import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import process from 'node:process'
import { PRODUCT_VERSION, UPSTREAM_VERSION } from '../../../shared/loft-build'
import { LOFTD_CLI_PACKAGE_FILENAME } from '../../../shared/remote-runtime/loftd-distribution/loftd-artifacts'
import {
  setAppEnvironment,
  type AppEnvironment
} from '../../../shared/app-lifecycle/app-environment'
import { createNodeServiceEnvironment } from '../../backend/node-service-environment'
import { setSecretStore } from '../../../shared/secure-storage/secret-store'
import { resolveLoftdInstallRoot, resolveLoftdPath } from './loftd-app-paths'
import { getLoftdCliLauncherPath } from '../serve-startup/loftd-cli-launcher'
import { createLoftdSecretStore, type LoftdSecretStore } from '../credentials/loftd-secret-store'
import { setSpeechServiceFactories } from '../../speech/speech-runtime-service'
import { loftdSpeechServiceFactories } from './loftd-speech-services'
import { enableOsTrustForLoftRequests } from '../../network/node-system-ca'

let quitRegisteredHandlers = (): void => {}

export function runLoftdQuitHandlers(): void {
  quitRegisteredHandlers()
}

function createNodeAppEnvironment(): AppEnvironment {
  const host = createNodeServiceEnvironment({
    getPath: resolveLoftdPath,
    getAppPath: () => resolveLoftdInstallRoot(),
    getVersion: () => process.env.AGENT_LOFT_VERSION ?? process.env.ORCA_VERSION ?? '0.0.0-orcad',
    isPackaged: () => true,
    getCliLauncherPath: getLoftdCliLauncherPath
  })
  quitRegisteredHandlers = host.runQuitHandlers
  return host.environment
}

let loftdSecretStore: LoftdSecretStore | null = null

export async function prepareLoftdSecretStore(
  keyDir: string,
  userDataPath: string
): Promise<boolean> {
  if (!loftdSecretStore) {
    throw new Error('orcad_secret_store_not_installed — call installOrcadHostAdapters() first')
  }
  return loftdSecretStore.prepare({ keyDir, userDataPath })
}

/** Stamp the bundle’s own release so inherited desktop versions cannot misidentify this server. */
export function stampLoftdAppVersion(installRoot: () => string = resolveLoftdInstallRoot): void {
  let version: unknown
  try {
    const path = join(installRoot(), ...LOFTD_CLI_PACKAGE_FILENAME.split('/'))
    const parsed: unknown = JSON.parse(readFileSync(path, 'utf8'))
    version = parsed && typeof parsed === 'object' && 'version' in parsed ? parsed.version : null
  } catch {
    return
  }
  if (typeof version === 'string' && version.length > 0) {
    // The CLI shows the product release. Paired clients compare engine versions.
    process.env.AGENT_LOFT_APP_VERSION = process.env.ORCA_APP_VERSION =
      version === PRODUCT_VERSION ? UPSTREAM_VERSION : version
  }
}

export function installLoftdHostAdapters(): void {
  enableOsTrustForLoftRequests()
  stampLoftdAppVersion()
  setAppEnvironment(createNodeAppEnvironment())
  loftdSecretStore = createLoftdSecretStore()
  setSecretStore(loftdSecretStore)
  setSpeechServiceFactories(loftdSpeechServiceFactories)
}
