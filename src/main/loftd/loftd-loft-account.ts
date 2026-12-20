import { GoogleConnect, installGoogleConnect } from '../google/google-connect'
import type { OrcadRelay } from './loftd-relay'
import type { BackendServiceCleanup } from '../backend/service-composition'
import { orcadServedProfileId } from './loftd-served-profile'
import type * as OrcadConnector from './loftd-connector'

/** Host the selected profile and direct integrations without advertising sign-in
 * capabilities or starting the cloud session and policy refresh timers. */
export async function installOrcadRelayAndAccount(
  runtime: { serveOrcaProfile: (profileId: string) => void },
  registerCleanup: (cleanup: BackendServiceCleanup) => void
): Promise<OrcadRelay> {
  const profileId = orcadServedProfileId()
  if (profileId) {
    runtime.serveOrcaProfile(profileId)
  }
  installGoogleConnect(new GoogleConnect())
  registerCleanup(() => installGoogleConnect(null))
  const idle = (): void => {}
  return { accountChanged: idle, signOutStarted: idle, start: idle }
}

/** The daemon's connector host, loaded on first use like its relay. */
export async function installOrcadConnectorHost(
  ...args: Parameters<typeof OrcadConnector.installOrcadConnector>
): Promise<ReturnType<typeof OrcadConnector.installOrcadConnector>> {
  const { installOrcadConnector } = await import('./loftd-connector')
  return installOrcadConnector(...args)
}
