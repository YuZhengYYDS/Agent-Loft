import { createHash, randomUUID } from 'node:crypto'

import {
  LOFTD_MIGRATION_MANIFEST_VERSION,
  parseLoftdMigrationManifest
} from '../../../../../shared/loftd-migration/loftd-migration-manifest-validation'

import type {
  LoftdMigrationCatalogPayload,
  LoftdMigrationManifest
} from '../../../../../shared/loftd-migration/loftd-migration-manifest'

import {
  LOFTD_MIGRATION_BLOB_KIND_CONTRACTS,
  type LoftdMigrationBlobDescriptor
} from '../../../../../shared/loftd-migration/loftd-migration-blob-transfer'

import {
  loftdMigrationAutomationRunHistoryBlob,
  serializeLoftdMigrationAutomationRunHistory,
  withLoftdMigrationAutomationRunHistory
} from '../../../../../shared/loftd-migration/loftd-migration-automation-run-history'

import type { SshTarget } from '../../../../../shared/remote-runtime/ssh/ssh-types'
import type { Store } from '../../../loading-store/store'
import { collectLoftdMigrationSourceCatalog } from './loftd-source-catalog'
import { computeLoftdMigrationManifestSha256 } from '../../../../loftd/migration/loftd-migration-manifest-digest'
import {
  IDENTITY_LOFTD_MIGRATION_PATH_REWRITER,
  rewriteLoftdMigrationPayloadPaths,
  type LoftdMigrationPathRewriter
} from '../../path-rewrite/loftd-migration-path-rewrite'

import {
  ORCAD_MIGRATION_MANIFEST_TOO_LARGE,
  describeOversizedLoftdMigrationPayload
} from '../../../../managed-server/migration/catalog/loftd-migration-payload-capacity'

import { formatFileSize } from '../../../../../shared/text/format-bytes'

import { hasDormantState } from '../dormancy/loftd-migration-dormant-state'

export type LoftdMigrationExportStore = Pick<
  Store,
  | 'collectLoftdMigrationSourceDormantState'
  | 'getFolderWorkspaces'
  | 'getProjectGroups'
  | 'getRepos'
> & {
  /** Groups the server's record wins for: still read for row ownership, never exported. */
  serverOwnedProjectGroupIds?: ReadonlySet<string>
}

export type LoftdMigrationManifestExportOptions = {
  migrationId?: string
  now?: () => Date
  destinationEnvironmentId?: string
  onlyCatalog?: LoftdMigrationCatalogIds
  /** Maps source paths to destination paths before signing; identity for an SSH host. */
  rewrite?: LoftdMigrationPathRewriter
  /** Re-export a journal written before run history moved out of the manifest, as it was signed. */
  inlineAutomationRuns?: boolean
}

export type LoftdMigrationExportedBlob = {
  descriptor: LoftdMigrationBlobDescriptor
  bytes: Buffer
}

export type LoftdMigrationManifestExport = {
  manifest: LoftdMigrationManifest
  /** The bytes of every blob the manifest names. */
  blobs: LoftdMigrationExportedBlob[]
}

export function createLoftdMigrationManifest(
  store: LoftdMigrationExportStore,
  target: SshTarget,
  options: LoftdMigrationManifestExportOptions = {}
): LoftdMigrationManifest {
  return exportLoftdMigrationManifest(store, target, options).manifest
}

export function exportLoftdMigrationManifest(
  store: LoftdMigrationExportStore,
  target: SshTarget,
  options: LoftdMigrationManifestExportOptions = {}
): LoftdMigrationManifestExport {
  const rewrite = options.rewrite ?? IDENTITY_LOFTD_MIGRATION_PATH_REWRITER
  const collected = restrictCatalog(
    collectLoftdMigrationSourceCatalog(store, target),
    options.onlyCatalog
  )
  const serverOwned = store.serverOwnedProjectGroupIds
  const sourcePayload = serverOwned
    ? {
        ...collected,
        projectGroups: collected.projectGroups.filter((group) => !serverOwned.has(group.id))
      }
    : collected
  const source = {
    sshTargetId: target.id,
    sshTargetGeneration: target.generation ?? null,
    targetLabel: target.label
  }
  const dormantState = store.collectLoftdMigrationSourceDormantState(
    source,
    sourcePayload,
    options.destinationEnvironmentId
  )
  // Select dormant state using source identities before rewriting destination paths.
  const rewritten = rewriteLoftdMigrationPayloadPaths(
    { ...sourcePayload, ...(hasDormantState(dormantState) ? { dormantState } : {}) },
    rewrite
  )
  const { payload, runHistory } = options.inlineAutomationRuns
    ? { payload: rewritten, runHistory: null }
    : moveAutomationRunsToBlob(rewritten)
  const unsigned = {
    version: LOFTD_MIGRATION_MANIFEST_VERSION,
    migrationId: options.migrationId ?? randomUUID(),
    createdAt: (options.now ?? (() => new Date()))().toISOString(),
    source,
    payload,
    ...(options.destinationEnvironmentId
      ? { destinationEnvironmentId: options.destinationEnvironmentId }
      : {})
  }
  try {
    // Sign what the journal and the host read back: the parsed form (the parser keeps only the fields
    // it knows) of the JSON (a value with toJSON serializes differently), never the live objects.
    const { manifestSha256: _unsigned, ...normalized } = parseLoftdMigrationManifest({
      ...JSON.parse(JSON.stringify(unsigned)),
      manifestSha256: UNSIGNED_DIGEST
    })
    if (runHistory) {
      // Refuse here what the destination's commit would refuse, while nothing is fenced.
      withLoftdMigrationAutomationRunHistory(normalized, runHistory.bytes.toString('utf8'))
    }
    return {
      manifest: { ...normalized, manifestSha256: computeLoftdMigrationManifestSha256(normalized) },
      blobs: runHistory ? [runHistory] : []
    }
  } catch (error) {
    if (error instanceof Error && error.message === ORCAD_MIGRATION_MANIFEST_TOO_LARGE) {
      throw new Error(describeOversizedLoftdMigrationPayload(payload))
    }
    throw error
  }
}

/** Run history scales with every run ever kept, so it travels beside the manifest, never in it. */
function moveAutomationRunsToBlob(payload: LoftdMigrationCatalogPayload): {
  payload: LoftdMigrationCatalogPayload
  runHistory: LoftdMigrationExportedBlob | null
} {
  if (!payload.dormantState?.automationRuns?.length) {
    return { payload, runHistory: null }
  }
  const { automationRuns, ...dormantState } = payload.dormantState
  // The JSON round trip matches what the manifest's own normalization keeps.
  const bytes = Buffer.from(
    serializeLoftdMigrationAutomationRunHistory(JSON.parse(JSON.stringify(automationRuns))),
    'utf8'
  )
  const maxBytes = LOFTD_MIGRATION_BLOB_KIND_CONTRACTS['automation-run-history'].maxBytes
  if (bytes.length > maxBytes) {
    throw new Error(
      `This SSH host's automation run history is too large to move to its Agent Loft server ` +
        `(${formatFileSize(bytes.length, 'up')}, limit ${formatFileSize(maxBytes, 'down')}). ` +
        `Delete automations you no longer need from this host's projects; their run history goes ` +
        `with them. Then reconnect. ` +
        `(orcad_migration_automation_run_history_too_large)`
    )
  }
  const ref = { sha256: createHash('sha256').update(bytes).digest('hex'), byteLength: bytes.length }
  return {
    payload: {
      ...payload,
      dormantState: { ...dormantState, automationRunHistory: ref }
    },
    runHistory: { descriptor: loftdMigrationAutomationRunHistoryBlob(ref), bytes }
  }
}

const UNSIGNED_DIGEST = '0'.repeat(64)

export type LoftdMigrationCatalogIds = {
  repositoryIds: ReadonlySet<string>
  folderWorkspaceIds: ReadonlySet<string>
  projectGroupIds: ReadonlySet<string>
}

export function loftdMigrationCatalogIds(
  payloads: readonly LoftdMigrationCatalogPayload[]
): LoftdMigrationCatalogIds {
  return {
    repositoryIds: new Set(payloads.flatMap((p) => p.repositories.map((row) => row.id))),
    folderWorkspaceIds: new Set(payloads.flatMap((p) => p.folderWorkspaces.map((row) => row.id))),
    projectGroupIds: new Set(payloads.flatMap((p) => p.projectGroups.map((row) => row.id)))
  }
}

function restrictCatalog(
  payload: LoftdMigrationCatalogPayload,
  ids: LoftdMigrationCatalogIds | undefined
): LoftdMigrationCatalogPayload {
  if (!ids) {
    return payload
  }
  return {
    repositories: payload.repositories.filter((row) => ids.repositoryIds.has(row.id)),
    folderWorkspaces: payload.folderWorkspaces.filter((row) => ids.folderWorkspaceIds.has(row.id)),
    projectGroups: payload.projectGroups.filter((row) => ids.projectGroupIds.has(row.id))
  }
}
