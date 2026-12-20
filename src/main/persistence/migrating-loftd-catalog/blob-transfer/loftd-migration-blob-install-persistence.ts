import { LOFTD_MIGRATION_BLOB_KIND_CONTRACTS } from '../../../../shared/loftd-migration/loftd-migration-blob-transfer'
import type { LoftdMigrationManifest } from '../../../../shared/loftd-migration/loftd-migration-manifest'
import type { PersistedState } from '../../../../shared/loft-profiles/persisted-state-types'
import { parsePaneKey } from '../../../../shared/workspace-layout/stable-pane-id'
import { getDaemonHistoryDir } from '../../../daemon/launch/daemon-launch-paths'
import { getHistoryRoot } from '../../../pty/history/terminal-history-paths'
import type { StoreRuntimeState } from '../../loading-store/store-runtime-state'
import {
  findLoftdMigrationImportReceipt,
  isLoftdMigrationCommitDurable
} from '../catalog-commit/loftd-catalog-receipt-ledger'
import {
  installLoftdMigrationReceivedBlobs,
  installLoftdMigrationReceivedTerminalHistory,
  type LoftdMigrationBlobInstall
} from './loftd-migration-blob-installers'
import { listLoftdMigrationReceivedBlobNames } from './loftd-migration-blob-staging'
import {
  loftdMigrationStagingKey,
  type LoftdMigrationRequestIdentity
} from './loftd-migration-staged-file'

type LoftdMigrationBlobInstallRuntime = Pick<
  StoreRuntimeState,
  | 'state'
  | 'loftdMigrationBlobRoot'
  | 'loftdTerminalRestoreHints'
  | 'paneShellPath'
  | 'deferredShellHistoryWorktreeIds'
  | 'writeGeneration'
  | 'lastDurableWriteGeneration'
  | 'loftdMigrationCommitWriteGenerations'
>

type ClockOptions = { now?: () => Date }
type InstallOptions = ClockOptions & {
  /** Defer history installation while shells run in its worktree. */
  worktreeHasLiveShells?: (worktreeId: string) => boolean
}

const loftdMigrationBlobInstallContext = Symbol('OrcadMigrationBlobInstallPersistence')
type LoftdMigrationBlobInstallContext = {
  runtime: LoftdMigrationBlobInstallRuntime
  /** One terminal-history install at a time, so two never race on a blob; it never rejects. */
  terminalHistoryInstalls: Promise<void>
  /** Migrations queued but not started: a repeated trigger (state polls) adds no second install. */
  queuedTerminalHistory: Set<string>
}

export class LoftdMigrationBlobInstallPersistence {
  readonly [loftdMigrationBlobInstallContext]: LoftdMigrationBlobInstallContext

  constructor(runtime: LoftdMigrationBlobInstallRuntime) {
    this[loftdMigrationBlobInstallContext] = {
      runtime,
      terminalHistoryInstalls: Promise.resolve(),
      queuedTerminalHistory: new Set()
    }
  }

  /** Settles once every terminal-history install queued so far has finished or failed. */
  whenLoftdMigrationTerminalHistoryInstalled(): Promise<void> {
    return this[loftdMigrationBlobInstallContext].terminalHistoryInstalls
  }

  /** Wait for durable commit or a restart could lose both the catalog and its consumed blobs. */
  installLoftdMigrationReceivedBlobs(
    manifest: LoftdMigrationManifest,
    options: InstallOptions = {}
  ): void {
    const receipt = findLoftdMigrationImportReceipt(
      this[loftdMigrationBlobInstallContext].runtime.state,
      manifest
    )
    if (receipt?.manifestSha256 !== manifest.manifestSha256) {
      return
    }
    installCommitted(this[loftdMigrationBlobInstallContext], manifest, options)
  }

  /** Recover interrupted installs; disk-loaded receipts already prove durability. */
  installPendingLoftdMigrationReceivedBlobs(options: InstallOptions = {}): void {
    const context = this[loftdMigrationBlobInstallContext]
    const { runtime } = context
    for (const receipt of [
      ...(runtime.state.loftdMigrationImportReceipts ?? []),
      ...(runtime.state.loftdMigrationEvictedReceipts ?? [])
    ]) {
      try {
        installCommitted(context, receipt, options)
      } catch (error) {
        console.error(
          `[orcad-migration] installing received blobs for ${receipt.migrationId} failed:`,
          error
        )
      }
    }
  }

  /** Only the runtime installs pending shell history. */
  hasPendingLoftdMigrationShellHistory(): boolean {
    const { runtime } = this[loftdMigrationBlobInstallContext]
    return [
      ...(runtime.state.loftdMigrationImportReceipts ?? []),
      ...(runtime.state.loftdMigrationEvictedReceipts ?? [])
    ].some((receipt) =>
      listLoftdMigrationReceivedBlobNames(
        runtime.loftdMigrationBlobRoot,
        receipt,
        'shell-history'
      ).some((key) => LOFTD_MIGRATION_BLOB_KIND_CONTRACTS['shell-history'].key.test(key))
    )
  }

  installDeferredLoftdMigrationShellHistory(
    worktreeId: string,
    options: InstallOptions = {}
  ): void {
    const { runtime } = this[loftdMigrationBlobInstallContext]
    if (runtime.deferredShellHistoryWorktreeIds.has(worktreeId)) {
      this.installPendingLoftdMigrationReceivedBlobs(options)
    }
  }

  /** Read without consuming. */
  peekLoftdMigrationTerminalRestoreHint(
    paneKey: string,
    worktreeId: string,
    options: ClockOptions = {}
  ): string | null {
    return this[loftdMigrationBlobInstallContext].runtime.loftdTerminalRestoreHints.peek(
      paneKey,
      worktreeId,
      clock(options)
    )
  }

  /** Consume after spawn, even if it used a different cwd. */
  consumeLoftdMigrationTerminalRestoreHint(paneKey: string, options: ClockOptions = {}): void {
    this[loftdMigrationBlobInstallContext].runtime.loftdTerminalRestoreHints.consume(
      paneKey,
      clock(options)
    )
  }
}

function installCommitted(
  context: LoftdMigrationBlobInstallContext,
  migration: LoftdMigrationRequestIdentity,
  options: InstallOptions
): void {
  if (!isLoftdMigrationCommitDurable(context.runtime, migration)) {
    return
  }
  const install = blobInstall(context.runtime, migration, options)
  queueTerminalHistoryInstall(context, install)
  installLoftdMigrationReceivedBlobs(install)
}

function queueTerminalHistoryInstall(
  context: LoftdMigrationBlobInstallContext,
  install: LoftdMigrationBlobInstall
): void {
  const key = loftdMigrationStagingKey(install.migration)
  if (context.queuedTerminalHistory.has(key)) {
    return
  }
  context.queuedTerminalHistory.add(key)
  context.terminalHistoryInstalls = context.terminalHistoryInstalls.then(async () => {
    context.queuedTerminalHistory.delete(key)
    try {
      await installLoftdMigrationReceivedTerminalHistory(install)
    } catch (error) {
      console.error(
        `[orcad-migration] installing terminal history for ${install.migration.migrationId} failed:`,
        error
      )
    }
  })
}

function blobInstall(
  runtime: LoftdMigrationBlobInstallRuntime,
  migration: LoftdMigrationRequestIdentity,
  options: InstallOptions
): LoftdMigrationBlobInstall {
  return {
    migration,
    root: runtime.loftdMigrationBlobRoot,
    terminalRestoreHints: runtime.loftdTerminalRestoreHints,
    shellHistoryRoot: getHistoryRoot(),
    terminalHistoryRoot: getDaemonHistoryDir(),
    paneShellPath: () => runtime.paneShellPath(runtime.state.settings?.terminalDefaultShell),
    worktreeHasLiveShells: options.worktreeHasLiveShells,
    deferredShellHistoryWorktreeIds: runtime.deferredShellHistoryWorktreeIds,
    paneWorktreeId: (paneKey) => findPaneWorktreeId(runtime.state, paneKey),
    workspacePath: (worktreeId) => findWorkspacePath(runtime.state, worktreeId),
    now: clock(options)
  }
}

function clock(options: ClockOptions): number {
  return (options.now ?? (() => new Date()))().getTime()
}

// A git worktree id carries its path; a folder workspace's is on its record.
function findWorkspacePath(state: PersistedState, worktreeId: string): string | null {
  const separator = worktreeId.indexOf('::')
  if (separator > 0) {
    return worktreeId.slice(separator + 2) || null
  }
  return state.folderWorkspaces.find((folder) => folder.id === worktreeId)?.folderPath ?? null
}

// The commit merged the moved session in with its worktree ids unchanged.
function findPaneWorktreeId(state: PersistedState, paneKey: string): string | null {
  const tabId = parsePaneKey(paneKey)?.tabId
  if (!tabId) {
    return null
  }
  const sessions = [state.workspaceSession, ...Object.values(state.workspaceSessionsByHostId ?? {})]
  for (const session of sessions) {
    for (const [worktreeId, tabs] of Object.entries(session?.tabsByWorktree ?? {})) {
      if (tabs.some((tab) => tab.id === tabId)) {
        return worktreeId
      }
    }
  }
  return null
}
