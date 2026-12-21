import type { FolderWorkspace } from '../folder-workspaces/folder-workspace-types'
import type { Automation } from '../automations/automation-definition'
import type { AutomationRun } from '../automations/history/automation-run'
import type { LoftdMigrationManifestVersion } from './loftd-migration-manifest-validation'
import type { ProjectGroup } from '../project/groups/project-group-types'
import type { Repo } from '../repository/repo-types'
import type { SparsePreset } from '../worktree/create-types'
import type { WorkspaceLineage, WorktreeLineage } from '../worktree/lineage-types'
import type { WorktreeMeta } from '../worktree/meta-types'
import type { RetiredNameRegistry } from '../worktree/naming/retired-name-registry'
import type { WorkspaceSessionState } from '../workspace-session/workspace-session-state-types'
import type { LoftdMigrationClientStatePayload } from './loftd-migration-client-state'
import type {
  LoftdMigrationSnapshotUploadState,
  LoftdMigrationTerminalScrollbackSnapshot
} from './loftd-migration-scrollback'
import type { LoftdMigrationBlobUploadState } from './loftd-migration-blob-transfer'

import { isRecord } from './loftd-migration-manifest-fields'

/** The relay-era SSH source: on the wire it never carries `kind` (see loftd-migration-source-kind). */
export type LoftdMigrationSshManifestSource = {
  sshTargetId: string
  sshTargetGeneration: number | null
  targetLabel: string
}

/** Explicit desktop WSL project scope prevents destination path inference; generation orders delta moves. */
export type LoftdMigrationLocalWslManifestSource = {
  kind: 'local-wsl'
  distro: string
  /** The distro's registry id, when known: a re-registered distro of the same name is another one. */
  distroGuid?: string
  scopeRepoIds: string[]
  scopeFolderWorkspaceIds: string[]
  generation: number
}

export type LoftdMigrationManifestSource =
  | LoftdMigrationSshManifestSource
  | LoftdMigrationLocalWslManifestSource

export type LoftdMigrationCatalogPayload = {
  repositories: Repo[]
  projectGroups: ProjectGroup[]
  folderWorkspaces: FolderWorkspace[]
  dormantState?: LoftdMigrationDormantStatePayload
}

export type LoftdMigrationDormantWorktreeMeta = {
  sourceKey: string
  worktreeId: string
  meta: WorktreeMeta
}

export type LoftdMigrationDormantWorktreeLineage = {
  sourceKey: string
  worktreeId: string
  lineage: WorktreeLineage
}

export type LoftdMigrationDormantWorkspaceLineage = {
  sourceKey: string
  childWorkspaceKey: string
  lineage: WorkspaceLineage
}

export type LoftdMigrationDormantRetiredNames = {
  repoId: string
  registry: RetiredNameRegistry
}

export type LoftdMigrationDormantRetirementNamespace = {
  sourceNamespaceKeys: string[]
  namespaceKey: string
  registry: RetiredNameRegistry
}

export type LoftdMigrationAutomationRunHistoryRef = {
  sha256: string
  byteLength: number
}

export type LoftdMigrationDormantStatePayload = {
  version: 1
  worktreeMeta: LoftdMigrationDormantWorktreeMeta[]
  worktreeLineage: LoftdMigrationDormantWorktreeLineage[]
  workspaceLineage: LoftdMigrationDormantWorkspaceLineage[]
  sparsePresets: SparsePreset[]
  retiredWorktreeNames: LoftdMigrationDormantRetiredNames[]
  retiredWorktreeNamespaces: LoftdMigrationDormantRetirementNamespace[]
  workspaceSession?: WorkspaceSessionState
  terminalScrollbackSnapshots?: LoftdMigrationTerminalScrollbackSnapshot[]
  automations?: Automation[]
  /** Inline runs, as older desktops send them; never alongside `automationRunHistory`. */
  automationRuns?: AutomationRun[]
  /** Digest of the runs sent as an `automation-run-history` blob, so history never bounds the manifest. */
  automationRunHistory?: LoftdMigrationAutomationRunHistoryRef
  /** Client-owned durable intent projected to the destination authority. */
  clientState?: LoftdMigrationClientStatePayload
}

export type LoftdMigrationManifest = {
  version: LoftdMigrationManifestVersion
  migrationId: string
  createdAt: string
  source: LoftdMigrationManifestSource
  payload: LoftdMigrationCatalogPayload
  /** Destination runtime identity used to re-key desktop routing after commit. */
  destinationEnvironmentId?: string
  manifestSha256: string
}

export type LoftdMigrationImportReceipt = {
  version: LoftdMigrationManifestVersion
  migrationId: string
  manifestSha256: string
  source: LoftdMigrationManifestSource
  importedAt: string
  repositoryIds: string[]
  projectGroupIds: string[]
  folderWorkspaceIds: string[]
}

export type LoftdMigrationStagedCatalog = {
  version: LoftdMigrationManifestVersion
  manifest: LoftdMigrationManifest
  stagedAt: string
}

export type LoftdMigrationCatalogState =
  | {
      state: 'absent'
      migrationId: string
      manifestSha256: string
    }
  | {
      state: 'staged'
      migrationId: string
      manifestSha256: string
      stagedAt: string
      snapshotUploads?: LoftdMigrationSnapshotUploadState[]
      /** Blobs staged so far; absent from hosts without the blob channel. */
      blobUploads?: LoftdMigrationBlobUploadState[]
    }
  | {
      state: 'committed'
      migrationId: string
      manifestSha256: string
      receipt: LoftdMigrationImportReceipt
    }

export type LoftdMigrationCatalogAbortResult = LoftdMigrationCatalogState & {
  aborted: boolean
  durableAbsent?: true
}

export type LoftdMigrationCatalogReference = Pick<
  LoftdMigrationManifest,
  'migrationId' | 'manifestSha256'
>

/** An abort by reference: no receipt, since an evicted one is rebuilt only from the manifest. */
export type LoftdMigrationCatalogReferenceAbortResult = LoftdMigrationCatalogReference & {
  state: 'absent' | 'committed'
  aborted: boolean
  durableAbsent?: true
  /** The receipt was flushed before this answer; older hosts never send it. */
  durableCommitted?: true
}

export function loftdMigrationManifestHashInput(
  manifest: Omit<LoftdMigrationManifest, 'manifestSha256'>
): string {
  return serializeLoftdMigrationValue(manifest)
}

export function serializeLoftdMigrationValue(value: unknown): string {
  return JSON.stringify(canonicalizeJsonValue(value))
}

function canonicalizeJsonValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalizeJsonValue)
  }
  if (!isRecord(value)) {
    return value
  }
  return Object.fromEntries(
    Object.entries(value)
      .filter(([, entry]) => entry !== undefined)
      .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
      .map(([key, entry]) => [key, canonicalizeJsonValue(entry)])
  )
}
