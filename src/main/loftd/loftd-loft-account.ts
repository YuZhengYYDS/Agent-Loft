import { GoogleConnect, installGoogleConnect } from '../google/google-connect'
import type { LoftdRelay } from './loftd-relay'
import type { BackendServiceCleanup } from '../backend/service-composition'
import { loftdServedProfileId } from './loftd-served-profile'
import type * as LoftdConnector from './loftd-connector'

/** Host the selected profile and direct integrations without advertising sign-in
 * capabilities or starting the cloud session and policy refresh timers. */
export async function installLoftdRelayAndAccount(
  runtime: { serveLoftProfile: (profileId: string) => void },
  registerCleanup: (cleanup: BackendServiceCleanup) => void
): Promise<LoftdRelay> {
  const profileId = loftdServedProfileId()
  if (profileId) {
    runtime.serveLoftProfile(profileId)
  }
  installGoogleConnect(new GoogleConnect())
  registerCleanup(() => installGoogleConnect(null))
  const idle = (): void => {}
  return { accountChanged: idle, signOutStarted: idle, start: idle }
}

/** The daemon's connector host, loaded on first use like its relay. */
export async function installLoftdConnectorHost(
  ...args: Parameters<typeof LoftdConnector.installLoftdConnector>
): Promise<ReturnType<typeof LoftdConnector.installLoftdConnector>> {
  const { installLoftdConnector } = await import('./loftd-connector')
  return installLoftdConnector(...args)
}
