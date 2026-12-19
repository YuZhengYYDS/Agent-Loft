import { getAppEnvironment, hasAppEnvironment } from '../../../shared/app-lifecycle/app-environment'
export type OrcaCloudAuthConfig = {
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

export function isPackagedOrcaBuild(): boolean {
  return hasAppEnvironment() && getAppEnvironment().isPackaged()
}

export function getOrcaCloudAuthConfig(
  _env?: NodeJS.ProcessEnv,
  _packaged?: boolean,
  _managed?: boolean
): { configured: true; config: OrcaCloudAuthConfig } | { configured: false; setupMessage: string } {
  return { configured: false, setupMessage: 'Cloud sign-in is unavailable in Agent Loft.' }
}

export function getOrcaPushGatewayUrl(_env?: NodeJS.ProcessEnv, _packaged?: boolean): string {
  throw new Error('Mobile push is unavailable in Agent Loft.')
}

export function allowsPlaintextOrcaCloudSession(
  _env?: NodeJS.ProcessEnv,
  _packaged?: boolean
): boolean {
  return false
}

export function isOrcaCloudDevAuthEnabled(_env?: NodeJS.ProcessEnv, _packaged?: boolean): boolean {
  return false
}
