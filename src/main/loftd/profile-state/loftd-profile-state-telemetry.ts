import type { LoftdProfileStateAuthoritySelection } from '../../../shared/remote-runtime/loftd-distribution/loftd-health-types'

/** Exclude paths, profile IDs and serialized state from fleet telemetry. */
export type { LoftdProfileStateAuthoritySelection }

type LoftdProfileStateTelemetrySink = (line: string) => void

export function formatLoftdProfileStateAuthoritySelected(
  selection: LoftdProfileStateAuthoritySelection
): string {
  // Select fields explicitly so structural typing cannot leak extra runtime data.
  return `[loftd-telemetry] ${JSON.stringify({
    event: 'profile_state_authority_selected',
    backend: selection.backend,
    classification: selection.classification,
    authority_mode: selection.authority_mode,
    runtime: selection.runtime,
    migrated: selection.migrated
  })}`
}

/** Use stderr without desktop dependencies; telemetry failures must not block serving. */
export function emitLoftdProfileStateAuthoritySelected(
  selection: LoftdProfileStateAuthoritySelection,
  sink: LoftdProfileStateTelemetrySink = (line) => console.error(line)
): void {
  try {
    sink(formatLoftdProfileStateAuthoritySelected(selection))
  } catch {}
}
