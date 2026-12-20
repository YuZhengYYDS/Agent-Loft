import { getAppEnvironment, hasAppEnvironment } from '../../../shared/app-lifecycle/app-environment'
export type LoftCloudAuthConfig = {
  apiBaseUrl: string
  authorizeEndpoint: string
  sessionEndpoint: string
  refreshEndpoint: string
  capabilitiesEndpoint: string
  profileEndpoint: string
  orgEndpoint: string
  logoutEndpoint: string
  relayTokenEndpoint: string
  connectorTokenEndpoint: string
  relayDirectorUrl: string
  clientId: string
  scope: string
}

export function isPackagedLoftBuild(): boolean {
  return hasAppEnvironment() && getAppEnvironment().isPackaged()
}

export function getLoftCloudAuthConfig(
  _env?: NodeJS.ProcessEnv,
  _packaged?: boolean,
  _managed?: boolean
): { configured: true; config: LoftCloudAuthConfig } | { configured: false; setupMessage: string } {
  return { configured: false, setupMessage: 'Cloud sign-in is unavailable in Agent Loft.' }
}

export function getLoftPushGatewayUrl(_env?: NodeJS.ProcessEnv, _packaged?: boolean): string {
  throw new Error('Mobile push is unavailable in Agent Loft.')
}

export function allowsPlaintextLoftCloudSession(
  _env?: NodeJS.ProcessEnv,
  _packaged?: boolean
): boolean {
  return false
}

export function isLoftCloudDevAuthEnabled(_env?: NodeJS.ProcessEnv, _packaged?: boolean): boolean {
  return false
}
