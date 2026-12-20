/** Expose fenced-source checks/release through the cutover port; conversion owns terminal assessment, export and fence acquisition. */
import type { LoftdMigrationSourceKind } from '../../../../shared/loftd-migration/loftd-migration-source-kind'
import type {
  LoftdMigrationCatalogPayload,
  LoftdMigrationManifest
} from '../../../../shared/loftd-migration/loftd-migration-manifest'
import type { LoftdMigrationSourceCutover } from '../../../../shared/loftd-migration/loftd-migration-source-cutover'
import type {
  LoftdMigrationExportedBlob,
  LoftdMigrationManifestExportOptions
} from '../../../persistence/migrating-loftd-catalog/source/catalog/loftd-migration-manifest-export'
import type {
  LoftdMigrationFenceResult,
  LoftdMigrationFenceState
} from '../../../ssh/migration-source/loftd-migration-source-fence'
import type { LoftdMigrationTerminalVerdict } from '../../../ssh/migration-source/loftd-migration-terminal-gate'

export type LoftdMigrationSourceCutoverPort = {
  /** Before every stage and commit; throws unless the fenced source still matches the journal.
   * Returns the bytes of the blobs its manifest names, which that match proves are the journaled ones. */
  verifyFence: (cutover: LoftdMigrationSourceCutover) => LoftdMigrationExportedBlob[]
  /** Drops the fence, then the journal; only on proof the destination holds nothing. */
  releaseFence: (cutover: LoftdMigrationSourceCutover) => Promise<void>
}

type LoftdMigrationFenceAcquireArgs = {
  destinationEnvironmentId: string
  destinationName: string
  terminalProof: LoftdMigrationTerminalVerdict
  now?: () => Date
  signal?: AbortSignal
}

export type LoftdMigrationSource = LoftdMigrationSourceCutoverPort & {
  readonly kind: LoftdMigrationSourceKind
  readonly journalKey: string
  collectCatalog: () => LoftdMigrationCatalogPayload
  /** Rewrite paths before signing; export must not mutate source. */
  exportManifest: (options?: LoftdMigrationManifestExportOptions) => LoftdMigrationManifest
  /** Before the fence. Loss of contact is `unverifiable`, never `exited`. */
  assessTerminals: () => Promise<LoftdMigrationTerminalVerdict>
  retireProvenExitedTerminals: (proof: LoftdMigrationTerminalVerdict) => void
  /** Throws when the journal cannot be read: an unreadable record keeps the source fenced. */
  resolveFence: () => LoftdMigrationFenceState
  /** Journal, then fence, then flush, then the terminal re-check under the fence. */
  acquireFence: (args: LoftdMigrationFenceAcquireArgs) => Promise<LoftdMigrationFenceResult>
}
