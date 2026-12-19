import { GoogleConnect, installGoogleConnect } from '../google/google-connect'
import type { OrcadRelay } from './orcad-relay'
import type { BackendServiceCleanup } from '../backend/service-composition'
import { orcadServedProfileId } from './orcad-served-profile'
import type * as OrcadConnector from './orcad-connector'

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
  const { installOrcadConnector } = await import('./orcad-connector')
  return installOrcadConnector(...args)
}
