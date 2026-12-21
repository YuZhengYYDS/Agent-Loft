import { parseLoftdMigrationCatalogReferenceAbortResult } from '../../../../shared/loftd-migration/loftd-migration-catalog-state'
import type {
  LoftdMigrationCatalogReference,
  LoftdMigrationCatalogReferenceAbortResult
} from '../../../../shared/loftd-migration/loftd-migration-manifest'
import { LOFTD_MIGRATION_CATALOG_ABORT_BY_REFERENCE_RUNTIME_CAPABILITY } from '../../../../shared/remote-runtime/protocol/loftd-runtime-capabilities'
import { parsePairingCode } from '../../../../shared/remote-runtime/pairing/pairing'
import type { RuntimeRpcResponse } from '../../../../shared/remote-runtime/rpc/runtime-rpc-envelope'
import {
  LOFTD_MIGRATION_DESTINATION_UNSUPPORTED,
  sendSupportedMigrationRequest,
  type CatalogRequestOptions
} from './loftd-migration-request'
import { advertisesCapability } from '../../../../shared/remote-runtime/protocol/loft-wire-names'

/** Unlike migration-unsupported, this refusal cannot prove no earlier stage exists. */
export const LOFTD_MIGRATION_DESTINATION_ABORT_BY_REFERENCE_UNSUPPORTED =
  'loftd_migration_destination_abort_by_reference_unsupported:Update Agent Loft on this host to cancel this move.'

/** Abort by manifest identity when the full request cannot fit the sealed frame. */
export async function abortRemoteLoftdMigrationCatalogByReference(
  pairingCode: string,
  manifest: LoftdMigrationCatalogReference,
  options: CatalogRequestOptions = {}
): Promise<LoftdMigrationCatalogReferenceAbortResult> {
  const pairing = parsePairingCode(pairingCode)
  if (!pairing) {
    throw new Error('loftd_migration_pairing_code_invalid')
  }
  let supportsReference = false
  let response: RuntimeRpcResponse<unknown>
  try {
    response = await sendSupportedMigrationRequest(
      pairing,
      'loftd.migration.abortCatalogByReference',
      { migrationId: manifest.migrationId, manifestSha256: manifest.manifestSha256 },
      options,
      false,
      null,
      (capabilities) => {
        supportsReference = advertisesCapability(
          capabilities,
          LOFTD_MIGRATION_CATALOG_ABORT_BY_REFERENCE_RUNTIME_CAPABILITY
        )
        if (!supportsReference) {
          throw new Error(LOFTD_MIGRATION_DESTINATION_ABORT_BY_REFERENCE_UNSUPPORTED)
        }
      }
    )
  } catch (error) {
    // A missing method on a host that advertised it proves nothing about what it staged.
    if (
      supportsReference &&
      error instanceof Error &&
      error.message === LOFTD_MIGRATION_DESTINATION_UNSUPPORTED
    ) {
      throw new Error(LOFTD_MIGRATION_DESTINATION_ABORT_BY_REFERENCE_UNSUPPORTED)
    }
    throw error
  }
  if (!response.ok) {
    throw new Error(`loftd_migration_abort_failed:${response.error.message}`)
  }
  return parseLoftdMigrationCatalogReferenceAbortResult(response.result, manifest)
}
