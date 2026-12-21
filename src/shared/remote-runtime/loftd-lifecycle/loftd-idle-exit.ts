import { LOFT_LOFTD_LIFECYCLE_NAMES } from '../../loft-persisted-names'
/** Managed SSH orcad stops after 15 unused minutes like the relay; the next connect restarts it. */
import { z } from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'
import { LOFTD_IDLE_TIMEOUT_ENV } from './loftd-idle-exit-env'
import {
  LEGACY_DAEMON_IDLE_STOP_FILE,
  LEGACY_LOFTD_IDLE_STOP_KIND
} from '../../legacy/orca-persisted-names'

export { LOFTD_IDLE_TIMEOUT_ENV }

/** Test-only quiet period; a client forwards it to the servers it launches. */
export const LOFTD_E2E_IDLE_TIMEOUT_ENV = 'ORCA_E2E_ORCAD_IDLE_TIMEOUT_MS'
export const LOFTD_IDLE_EXIT_TIMEOUT_MS = 15 * 60_000
const LOFTD_E2E_IDLE_TIMEOUT_MAX_MS = 60 * 60_000

export function readLoftdE2EIdleTimeoutMs(env: NodeJS.ProcessEnv): number | null {
  const raw = env.AGENT_LOFT_E2E_LOFTD_IDLE_TIMEOUT_MS ?? env[LOFTD_E2E_IDLE_TIMEOUT_ENV]
  const value = raw ? Number(raw) : Number.NaN
  return Number.isSafeInteger(value) && value >= 1 && value <= LOFTD_E2E_IDLE_TIMEOUT_MAX_MS
    ? value
    : null
}

const LOFTD_IDLE_TIMEOUT_MIN_MS = 60_000
/** WSL hosts: an idle orcad holds the distro's VM (about 1.2 GB); a cold reopen costs about 4 s. */
export const WSL_LOFTD_IDLE_EXIT_TIMEOUT_MS = 5 * 60_000

/** Only shortens the default; anything unset, malformed or under a minute keeps it. */
export function readLoftdIdleTimeoutMs(env: NodeJS.ProcessEnv): number | null {
  const raw = env.AGENT_LOFT_LOFTD_IDLE_TIMEOUT_MS ?? env[LOFTD_IDLE_TIMEOUT_ENV]
  const value = raw ? Number(raw) : Number.NaN
  return Number.isSafeInteger(value) &&
    value >= LOFTD_IDLE_TIMEOUT_MIN_MS &&
    value <= LOFTD_IDLE_EXIT_TIMEOUT_MS
    ? value
    : null
}

/** Written to the data root just before an idle stop; the next start reports and clears it. */
export const LOFTD_IDLE_STOP_RECORD_FILENAME = LEGACY_DAEMON_IDLE_STOP_FILE

export const LoftdIdleStopRecordSchema = lazyZodSchema(() =>
  z.object({
    schemaVersion: z.literal(1),
    kind: z.enum([LOFT_LOFTD_LIFECYCLE_NAMES.idleStop, LEGACY_LOFTD_IDLE_STOP_KIND]),
    pid: z.number().int().positive(),
    version: z.string().max(255),
    quietSince: z.iso.datetime({ offset: true }),
    stoppedAt: z.iso.datetime({ offset: true }),
    idleTimeoutMs: z.number().int().positive()
  })
)

export type LoftdIdleStopRecord = z.infer<typeof LoftdIdleStopRecordSchema>

/**
 * In a WSL distro's data root (`~/.orca`): orcad's pid, written on an idle stop that left no
 * terminal daemon. The distro holder ends once that pid exits, so WSL may stop the idle distro.
 */
export const ORCAD_WSL_HOLDER_RELEASE_FILENAME = 'wsl-holder-release'

/** Beside the release request: the first few things keeping an idle distro held, one line. */
export const ORCAD_WSL_HOLDER_BLOCKED_FILENAME = 'wsl-holder-blocked'
