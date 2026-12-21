// Build scripts load this file under Node with `--import=tsx`; it imports only zod and the persisted names.
import { LOFT_LOFTD_LIFECYCLE_NAMES } from '../../loft-persisted-names'
import { z } from 'zod'
import {
  LEGACY_LOFTD_PROFILE_PREFLIGHT_FLAG,
  LEGACY_LOFTD_PROFILE_STATE_READY,
  LEGACY_LOFTD_STARTUP_PREFLIGHT_FLAG
} from '../../legacy/orca-persisted-names'

// Preflights run the bundle this desktop staged, so they send the new flag; launches may reach a 1.7.x server and keep the old one. The entry point accepts both.
export const LOFTD_PROFILE_PREFLIGHT_FLAG = '--loftd-profile-state-preflight'
export const LOFTD_STARTUP_PREFLIGHT_FLAG = '--loftd-startup-preflight'
export const LOFTD_PROFILE_PREFLIGHT_FLAGS: readonly string[] = [
  LOFTD_PROFILE_PREFLIGHT_FLAG,
  LEGACY_LOFTD_PROFILE_PREFLIGHT_FLAG
]
export const LOFTD_STARTUP_PREFLIGHT_FLAGS: readonly string[] = [
  LOFTD_STARTUP_PREFLIGHT_FLAG,
  LEGACY_LOFTD_STARTUP_PREFLIGHT_FLAG
]
/** Asks a profile preflight to record the slot's startup qualification; a build that predates it ignores the variable. */
export const ORCAD_RECORD_STARTUP_QUALIFICATION_ENV = 'ORCAD_RECORD_STARTUP_QUALIFICATION'
export const LOFTD_PROFILE_PREFLIGHT_TIMEOUT_MS = 90_000
// Server startup follows the disposable native/SQLite probe on every bundled launch.
export const LOFTD_STARTUP_READINESS_TIMEOUT_MS = LOFTD_PROFILE_PREFLIGHT_TIMEOUT_MS + 90_000

export const LOFTD_PREFLIGHT_RUNTIMES = ['node', 'bun'] as const

/** The runtime the caller launched; the candidate must prove it ran under exactly this one. */
export type LoftdPreflightRuntimeIdentity = {
  runtime: (typeof LOFTD_PREFLIGHT_RUNTIMES)[number]
  runtimeVersion: string
}

export const loftdProfilePreflightResponseSchema = z.object({
  type: z.enum([LOFT_LOFTD_LIFECYCLE_NAMES.profileStateReady, LEGACY_LOFTD_PROFILE_STATE_READY]),
  nonce: z.string().uuid(),
  runtime: z.enum(LOFTD_PREFLIGHT_RUNTIMES),
  runtimeVersion: z.string().min(1),
  artifactVersion: z.string().regex(/^\d+\.\d+\.\d+\+[a-f0-9]{12}$/),
  sqliteVersion: z.string().min(1),
  revision: z.number().int().positive(),
  /** Daemon generations alive under the served data root, when asked; null when unverifiable. */
  liveDaemonProtocols: z.array(z.number().int().positive()).nullable().optional(),
  /** Candidate daemon protocol facts so older updaters can check live daemon compatibility. */
  daemonProtocol: z
    .object({
      protocolVersion: z.number().int().positive(),
      previousProtocolVersions: z.array(z.number().int().positive())
    })
    .optional(),
  /** Declared from the build's own code: it waits for its supervisor's commit and takes no agent work before it. */
  candidateCommit: z
    .object({ supervisorIpc: z.string().min(1), heldIngress: z.boolean() })
    .optional(),
  /** This run recorded the slot's startup qualification for its next launch. */
  startupQualified: z.boolean().optional()
})

export type LoftdProfilePreflightResponse = z.infer<typeof loftdProfilePreflightResponseSchema>

/** A fresh challenge prevents stale or unrelated output from admitting a candidate. */
export function parseLoftdProfilePreflight(
  output: string,
  nonce: string,
  expected: LoftdPreflightRuntimeIdentity | readonly LoftdPreflightRuntimeIdentity[],
  artifactVersion?: string
): LoftdProfilePreflightResponse {
  const response = loftdProfilePreflightResponseSchema.parse(JSON.parse(output.trim()))
  const expectedList = Array.isArray(expected) ? expected : [expected]
  const runtimeMatches = expectedList.some(
    (candidate) =>
      response.runtime === candidate.runtime &&
      (candidate.runtimeVersion === '*' || response.runtimeVersion === candidate.runtimeVersion)
  )
  if (
    response.nonce !== nonce ||
    !runtimeMatches ||
    (artifactVersion !== undefined && response.artifactVersion !== artifactVersion)
  ) {
    throw new Error('Profile preflight did not run under the expected candidate runtime')
  }
  return response
}
