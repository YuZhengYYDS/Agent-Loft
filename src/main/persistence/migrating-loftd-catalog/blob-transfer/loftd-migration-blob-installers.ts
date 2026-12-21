// Validate blob contents before commit; install only advertised kinds after durable commit.
import { servesWslMovedPaneHistory } from '../../../loftd/migration/loftd-migration-wsl-destination'
import { readFileSync, rmSync } from 'node:fs'
import { dirname } from 'node:path'
import type { LoftdMigrationBlobKind } from '../../../../shared/loftd-migration/loftd-migration-blob-transfer'
import type { LoftdMigrationManifest } from '../../../../shared/loftd-migration/loftd-migration-manifest'
import {
  LOFTD_MIGRATION_TERMINAL_RESTORE_HINTS_KEY,
  parseLoftdMigrationTerminalRestoreHintsText,
  type LoftdMigrationTerminalRestoreHint
} from '../../../../shared/loftd-migration/loftd-migration-terminal-restore-hints'
import { syncDirectoryDurablySync } from '../../../filesystem/durable-file-write'
import {
  getLoftdMigrationReceivedBlobPath,
  stagedLoftdMigrationBlobFiles
} from './loftd-migration-blob-staging'
import {
  loftdMigrationStagingKey,
  type LoftdMigrationRequestIdentity
} from './loftd-migration-staged-file'
import {
  assertLoftdMigrationShellHistoryValid,
  installLoftdMigrationShellHistory
} from '../terminal-history/loftd-shell-history-installer'
import {
  assertLoftdMigrationTerminalHistoryValid,
  installLoftdMigrationTerminalHistory
} from '../terminal-history/loftd-terminal-history-installer'
import type {
  LoftdTerminalRestoreHintPlacement,
  LoftdTerminalRestoreHintStore
} from '../terminal-history/loftd-terminal-restore-hint-store'

type LoftdMigrationStagedBlobFile = {
  key: string
  path: string
  manifest: LoftdMigrationManifest
}

type LoftdMigrationBlobContentCheck = (file: LoftdMigrationStagedBlobFile) => void

const UTF8 = new TextDecoder('utf-8', { fatal: true })

const BLOB_CONTENT_CHECKS: Partial<Record<LoftdMigrationBlobKind, LoftdMigrationBlobContentCheck>> =
  {
    'terminal-restore-hints': ({ path }) => {
      parseLoftdMigrationTerminalRestoreHintsText(decodeUtf8(readFileSync(path)))
    },
    'shell-history': ({ key, path, manifest }) => {
      assertLoftdMigrationShellHistoryValid(key, path, manifest.payload)
    },
    'terminal-history': ({ key, path, manifest }) => {
      assertLoftdMigrationTerminalHistoryValid(key, path, manifest)
    }
  }

/** Reject malformed content before commit while the source still owns everything. */
export function assertLoftdMigrationBlobContentsValid(
  manifest: LoftdMigrationManifest,
  root: string
): void {
  for (const { descriptor, path } of stagedLoftdMigrationBlobFiles(manifest, root)) {
    const check = BLOB_CONTENT_CHECKS[descriptor.blobKind]
    if (!check) {
      continue
    }
    try {
      check({ key: descriptor.key, path, manifest })
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error)
      throw new Error(`loftd_migration_blob_content_invalid:${descriptor.blobKind}:${reason}`)
    }
  }
}

export type LoftdMigrationBlobInstall = {
  migration: LoftdMigrationRequestIdentity
  root: string
  terminalRestoreHints: LoftdTerminalRestoreHintStore
  /** This host's getHistoryRoot(). */
  shellHistoryRoot: string
  /** This host's `getDaemonHistoryDir()`, where its terminals' checkpoints live. */
  terminalHistoryRoot: string
  /** The shell binary a new pane on this host would actually run. */
  paneShellPath: () => string
  /** Defer without runtime evidence: shells surviving a restart could overwrite installed history. */
  worktreeHasLiveShells?: (worktreeId: string) => boolean
  deferredShellHistoryWorktreeIds: Set<string>
  paneWorktreeId: (paneKey: string) => string | null
  /** The workspace's folder on this host, or null when it is not here. */
  workspacePath: (worktreeId: string) => string | null
  now: number
}

/** Retain failed blobs for retry; installed-migration markers prevent consumed hints from reviving. */
export function installLoftdMigrationReceivedBlobs(install: LoftdMigrationBlobInstall): void {
  let firstError: unknown = null
  // Keep failures independent so other blob kinds can still install.
  for (const installKind of [
    installTerminalRestoreHints,
    installShellHistory,
    removeImportedAutomationRunHistory
  ]) {
    try {
      installKind(install)
    } catch (error) {
      firstError ??= error
    }
  }
  if (firstError !== null) {
    throw firstError
  }
}

// The durable commit already holds these runs; the blob only served that commit.
function removeImportedAutomationRunHistory(install: LoftdMigrationBlobInstall): void {
  rmSync(
    getLoftdMigrationReceivedBlobPath(install.root, install.migration, {
      blobKind: 'automation-run-history',
      key: 'migration'
    }),
    { force: true }
  )
}

/** A failure keeps the blob for the next install; callers serialize these so two never race on one blob. */
export async function installLoftdMigrationReceivedTerminalHistory(
  install: LoftdMigrationBlobInstall
): Promise<void> {
  // Only a WSL host advertises terminal history, so no other destination should hold any.
  if (!servesWslMovedPaneHistory()) {
    return
  }
  await installLoftdMigrationTerminalHistory({
    migration: install.migration,
    root: install.root,
    historyRoot: install.terminalHistoryRoot,
    paneWorktreeId: install.paneWorktreeId,
    workspacePath: install.workspacePath,
    now: install.now
  })
}

function installShellHistory(install: LoftdMigrationBlobInstall): void {
  if (!install.worktreeHasLiveShells) {
    return
  }
  installLoftdMigrationShellHistory({
    migration: install.migration,
    root: install.root,
    historyRoot: install.shellHistoryRoot,
    paneShellPath: install.paneShellPath,
    worktreeHasLiveShells: install.worktreeHasLiveShells,
    deferredWorktreeIds: install.deferredShellHistoryWorktreeIds,
    now: install.now
  })
}

function installTerminalRestoreHints(install: LoftdMigrationBlobInstall): void {
  const path = getLoftdMigrationReceivedBlobPath(install.root, install.migration, {
    blobKind: 'terminal-restore-hints',
    key: LOFTD_MIGRATION_TERMINAL_RESTORE_HINTS_KEY
  })
  let bytes: Buffer
  try {
    bytes = readFileSync(path)
  } catch {
    return
  }
  const migrationKey = loftdMigrationStagingKey(install.migration)
  if (!install.terminalRestoreHints.hasInstalledMigration(migrationKey)) {
    try {
      const document = parseLoftdMigrationTerminalRestoreHintsText(decodeUtf8(bytes))
      install.terminalRestoreHints.install(
        { migrationKey, migrationId: install.migration.migrationId },
        placeHints(document.hints, install.paneWorktreeId),
        install.now
      )
    } catch (error) {
      if (!isHintFormatError(error)) {
        throw error
      }
      // Pre-commit validation passed; damaged hints can only fall back to the default folder now.
      console.error(
        `[loftd-migration] dropped unreadable terminal restore hints for ${install.migration.migrationId}:`,
        error
      )
    }
  }
  rmSync(path, { force: true })
  syncDirectoryDurablySync(dirname(path))
}

// Drop hints whose panes have no worktree on this host.
function placeHints(
  hints: readonly LoftdMigrationTerminalRestoreHint[],
  paneWorktreeId: (paneKey: string) => string | null
): LoftdTerminalRestoreHintPlacement[] {
  return hints.flatMap((hint) => {
    const worktreeId = paneWorktreeId(hint.paneKey)
    return worktreeId ? [{ ...hint, worktreeId }] : []
  })
}

function decodeUtf8(bytes: Buffer): string {
  try {
    return UTF8.decode(bytes)
  } catch {
    throw new Error('loftd_migration_terminal_restore_hints_not_utf8')
  }
}

function isHintFormatError(error: unknown): boolean {
  return error instanceof Error && error.message.startsWith('loftd_migration_terminal_restore_')
}
