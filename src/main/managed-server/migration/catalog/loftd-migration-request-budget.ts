import type { LoftdMigrationManifest } from '../../../../shared/loftd-migration/loftd-migration-manifest'
import {
  REMOTE_RUNTIME_MAX_INBOUND_REQUEST_JSON_BYTES,
  REMOTE_RUNTIME_REQUEST_ENVELOPE_RESERVE_BYTES
} from '../../../../shared/remote-runtime/remote-runtime-memory-limits'
import { describeOversizedLoftdMigrationPayload } from './loftd-migration-payload-capacity'

/** The largest catalog-request params that still fit the host's sealed inbound frame. */
export const LOFTD_MIGRATION_REQUEST_PARAMS_BUDGET_BYTES =
  REMOTE_RUNTIME_MAX_INBOUND_REQUEST_JSON_BYTES - REMOTE_RUNTIME_REQUEST_ENVELOPE_RESERVE_BYTES

/** Reject oversized manifest requests before fencing: stage/state/full abort would all exceed the sealed frame and close its socket. */
export function assertLoftdMigrationRequestFits(params: {
  manifest: LoftdMigrationManifest
}): void {
  if (!loftdMigrationRequestFits(params)) {
    throw new Error(
      describeOversizedLoftdMigrationPayload(
        params.manifest.payload,
        LOFTD_MIGRATION_REQUEST_PARAMS_BUDGET_BYTES
      )
    )
  }
}

export function loftdMigrationRequestFits(params: { manifest: LoftdMigrationManifest }): boolean {
  return (
    Buffer.byteLength(JSON.stringify(params), 'utf8') <= LOFTD_MIGRATION_REQUEST_PARAMS_BUDGET_BYTES
  )
}
