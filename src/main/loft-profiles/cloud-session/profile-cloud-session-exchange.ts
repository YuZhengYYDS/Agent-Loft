import type {
  LoftCloudCapabilities,
  LoftCloudOrgSummary,
  LoftProfileCloudSummary
} from '../../../shared/loft-profiles/loft-profiles'

export type LoftCloudSessionExchangeResponse = {
  accessToken: string
  refreshToken: string
  expiresAt: number
  cloud: LoftProfileCloudSummary
  organizations?: LoftCloudOrgSummary[]
  capabilities: LoftCloudCapabilities
  /** From a refresh that sent this install's machine id, on an auth service that issues it. */
  wakeToken?: LoftCloudWakeToken
}

/** Opens the invite wake socket only; refused as any other token. */
export type LoftCloudWakeToken = { token: string; expiresAt: number }
