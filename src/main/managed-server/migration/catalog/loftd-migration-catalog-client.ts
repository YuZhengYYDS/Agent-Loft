import { hasModernAutomationLaunchSetup } from '../../../../shared/automations/launch/automation-launch-setup'
import { automationCanonicalLaunchSetup } from '../../../../shared/automations/launch/automation-canonical-launch-setup'
import { AUTOMATION_LAUNCH_SETUP_RUNTIME_CAPABILITY } from '../../../../shared/automations/automation-runtime-capabilities'
import {
  parseLoftdMigrationCatalogAbortResult,
  parseLoftdMigrationCatalogState
} from '../../../../shared/loftd-migration/loftd-migration-catalog-state'

import type {
  LoftdMigrationCatalogAbortResult,
  LoftdMigrationCatalogState,
  LoftdMigrationManifest
} from '../../../../shared/loftd-migration/loftd-migration-manifest'

import {
  findUnsupportedMigrationBlobKind,
  loftdMigrationBlobKindUnsupportedBlocker
} from '../../../../shared/loftd-migration/loftd-migration-blob-transfer'

import type { LoftdMigrationBlobDescriptor } from '../../../../shared/loftd-migration/loftd-migration-blob-transfer'
import { loftdMigrationManifestBlobs } from '../../../../shared/loftd-migration/loftd-migration-automation-run-history'
import { parsePairingCode } from '../../../../shared/remote-runtime/pairing/pairing'
import { assertLoftdMigrationRequestFits } from './loftd-migration-request-budget'
import { hasExtraAgentArgs } from '../../../../shared/agent-launch/startup/automation-extra-agent-args'
import { requiredLoftdMigrationSourceCapability } from '../../../../shared/loftd-migration/loftd-migration-source-kind'
import type { CatalogRequestOptions } from './loftd-migration-request'
import { sendSupportedMigrationRequest } from './loftd-migration-request'

type LoftdCatalogMigrationOperation = 'abort' | 'commit' | 'stage' | 'state'

const METHOD_BY_OPERATION: Record<LoftdCatalogMigrationOperation, string> = {
  abort: 'loftd.migration.abortCatalog',
  commit: 'loftd.migration.commitCatalog',
  stage: 'loftd.migration.stageCatalog',
  state: 'loftd.migration.catalogState'
}

export function stageRemoteLoftdMigrationCatalog(
  pairingCode: string,
  manifest: LoftdMigrationManifest,
  options: CatalogRequestOptions = {}
): Promise<LoftdMigrationCatalogState> {
  return requestCatalogState(pairingCode, 'stage', manifest, options)
}

/** Expected blobs make the destination refuse incomplete commits. */
export async function commitRemoteLoftdMigrationCatalog(
  pairingCode: string,
  manifest: LoftdMigrationManifest,
  options: CatalogRequestOptions & {
    expectedBlobs?: readonly LoftdMigrationBlobDescriptor[]
  } = {}
): Promise<LoftdMigrationCatalogState> {
  const result = await request(pairingCode, 'commit', manifest, options, options.expectedBlobs)
  return parseLoftdMigrationCatalogState(result, manifest)
}

export function readRemoteLoftdMigrationCatalogState(
  pairingCode: string,
  manifest: LoftdMigrationManifest,
  options: CatalogRequestOptions = {}
): Promise<LoftdMigrationCatalogState> {
  return requestCatalogState(pairingCode, 'state', manifest, options)
}

export async function abortRemoteLoftdMigrationCatalog(
  pairingCode: string,
  manifest: LoftdMigrationManifest,
  options: CatalogRequestOptions = {}
): Promise<LoftdMigrationCatalogAbortResult> {
  const result = await request(pairingCode, 'abort', manifest, options)
  const parsed = parseLoftdMigrationCatalogAbortResult(result, manifest)
  // Older already-absent replies prove no durability, unlike real aborts.
  if (parsed.state === 'absent' && !parsed.aborted && parsed.durableAbsent !== true) {
    throw new Error('loftd_migration_abort_durability_unverifiable:destination_update_required')
  }
  return parsed
}

async function requestCatalogState(
  pairingCode: string,
  operation: Exclude<LoftdCatalogMigrationOperation, 'abort'>,
  manifest: LoftdMigrationManifest,
  options: CatalogRequestOptions
): Promise<LoftdMigrationCatalogState> {
  const result = await request(pairingCode, operation, manifest, options)
  return parseLoftdMigrationCatalogState(result, manifest)
}

async function request(
  pairingCode: string,
  operation: LoftdCatalogMigrationOperation,
  manifest: LoftdMigrationManifest,
  options: CatalogRequestOptions,
  expectedBlobs: readonly LoftdMigrationBlobDescriptor[] = []
): Promise<unknown> {
  const pairing = parsePairingCode(pairingCode)
  if (!pairing) {
    throw new Error('loftd_migration_pairing_code_invalid')
  }
  // Preserve exact { manifest } wire shape for blob-free and SSH moves.
  const params = expectedBlobs.length > 0 ? { manifest, expectedBlobs } : { manifest }
  // Validation-size limits can exceed sealed-frame capacity; reject before the host closes the socket.
  assertLoftdMigrationRequestFits(params)
  const imports = operation === 'stage' || operation === 'commit'
  const carriesExtraAgentArgs =
    imports &&
    (manifest.payload.dormantState?.automations ?? []).some((automation) =>
      hasExtraAgentArgs(automation.extraAgentArgs)
    )
  // An older host would drop the blob a manifest names and import without its rows.
  const requiredBlobs = imports
    ? [...expectedBlobs, ...loftdMigrationManifestBlobs(manifest)]
    : expectedBlobs
  const response = await sendSupportedMigrationRequest(
    pairing,
    METHOD_BY_OPERATION[operation],
    params,
    options,
    carriesExtraAgentArgs,
    // Recheck source capabilities on every operation; older hosts may misparse non-SSH sources.
    requiredLoftdMigrationSourceCapability(manifest.source),
    // Hosts without blob capability would strip expectedBlobs and commit unchecked.
    (capabilities) => {
      if (
        imports &&
        (manifest.payload.dormantState?.automations ?? []).some((automation) =>
          hasModernAutomationLaunchSetup(automationCanonicalLaunchSetup(automation))
        ) &&
        !capabilities.includes(AUTOMATION_LAUNCH_SETUP_RUNTIME_CAPABILITY)
      ) {
        throw new Error(
          'Update Agent Loft on the destination host to keep automation agent launch settings.'
        )
      }
      const unsupported = findUnsupportedMigrationBlobKind(requiredBlobs, capabilities)
      if (unsupported) {
        throw new Error(loftdMigrationBlobKindUnsupportedBlocker(unsupported))
      }
    }
  )
  if (!response.ok) {
    throw new Error(`loftd_migration_${operation}_failed:${response.error.message}`)
  }
  return response.result
}
