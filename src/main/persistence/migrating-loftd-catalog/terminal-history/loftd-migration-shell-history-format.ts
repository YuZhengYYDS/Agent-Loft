// The JSON header carries the unhashed worktree ID needed for history GC; raw history follows.
import { z } from 'zod'
import { lazyZodSchema } from '../../../../shared/schema/lazy-zod-schema'
import { LOFTD_MIGRATION_BLOB_KIND_CONTRACTS } from '../../../../shared/loftd-migration/loftd-migration-blob-transfer'
import { hashWorktreeId } from '../../../pty/history/terminal-history-id'

// fish history lives outside Agent Loft's store and cannot migrate.
export const LOFTD_MIGRATION_SHELL_HISTORY_SHELLS = ['zsh', 'bash'] as const

export type LoftdMigrationShellHistoryShell = (typeof LOFTD_MIGRATION_SHELL_HISTORY_SHELLS)[number]

export const LOFTD_MIGRATION_SHELL_HISTORY_VERSION = 1
/** Bound header scanning; worktree IDs contain a repo ID and path. */
export const LOFTD_MIGRATION_SHELL_HISTORY_HEADER_SCAN_BYTES = 16 * 1024
const NEWLINE = 0x0a

const HeaderSchema = lazyZodSchema(() =>
  z.object({
    version: z.literal(LOFTD_MIGRATION_SHELL_HISTORY_VERSION),
    worktreeId: z.string().min(1),
    loginShell: z.literal(true).optional()
  })
)

export const MAX_LOFTD_MIGRATION_SHELL_HISTORY_BYTES =
  LOFTD_MIGRATION_BLOB_KIND_CONTRACTS['shell-history'].maxBytes

export type LoftdMigrationShellHistoryKey = {
  worktreeHash: string
  shell: LoftdMigrationShellHistoryShell
}

export type LoftdMigrationShellHistoryHeader = {
  worktreeId: string
  /** WSL bridge history uses bash_history for the distro login shell when no zsh sibling exists. */
  loginShell: boolean
  byteLength: number
}

export function loftdMigrationShellHistoryKey(
  worktreeId: string,
  shell: LoftdMigrationShellHistoryShell
): string {
  return `${hashWorktreeId(worktreeId)}-${shell}`
}

export function shellHistoryFileName(shell: LoftdMigrationShellHistoryShell): string {
  return `${shell}_history`
}

export function parseLoftdMigrationShellHistoryKey(key: string): LoftdMigrationShellHistoryKey {
  if (!LOFTD_MIGRATION_BLOB_KIND_CONTRACTS['shell-history'].key.test(key)) {
    throw new Error('loftd_migration_shell_history_key_invalid')
  }
  const [worktreeHash, shell] = key.split('-')
  const supported = LOFTD_MIGRATION_SHELL_HISTORY_SHELLS.find((entry) => entry === shell)
  if (!supported) {
    throw new Error('loftd_migration_shell_history_shell_unsupported')
  }
  return { worktreeHash, shell: supported }
}

export function encodeLoftdMigrationShellHistoryHeader(
  worktreeId: string,
  options: { loginShell?: boolean } = {}
): Buffer {
  const document = {
    version: LOFTD_MIGRATION_SHELL_HISTORY_VERSION,
    worktreeId,
    ...(options.loginShell ? { loginShell: true } : {})
  }
  const header = Buffer.from(`${JSON.stringify(document)}\n`, 'utf8')
  if (header.length > LOFTD_MIGRATION_SHELL_HISTORY_HEADER_SCAN_BYTES) {
    throw new Error('loftd_migration_shell_history_worktree_id_too_long')
  }
  return header
}

/** Verify the header matches the hashed key; totalBytes includes the header and must leave history bytes. */
export function parseLoftdMigrationShellHistoryHeader(
  key: string,
  head: Buffer,
  totalBytes: number
): LoftdMigrationShellHistoryHeader {
  const parsedKey = parseLoftdMigrationShellHistoryKey(key)
  const end = head.subarray(0, LOFTD_MIGRATION_SHELL_HISTORY_HEADER_SCAN_BYTES).indexOf(NEWLINE)
  if (end === -1) {
    throw new Error('loftd_migration_shell_history_header_invalid')
  }
  const { worktreeId, loginShell } = parseHeaderLine(head.subarray(0, end))
  if (hashWorktreeId(worktreeId) !== parsedKey.worktreeHash) {
    throw new Error('loftd_migration_shell_history_key_mismatch')
  }
  const byteLength = end + 1
  if (totalBytes <= byteLength) {
    throw new Error('loftd_migration_shell_history_empty')
  }
  return { worktreeId, loginShell, byteLength }
}

function parseHeaderLine(line: Buffer): { worktreeId: string; loginShell: boolean } {
  try {
    const parsed = HeaderSchema.safeParse(
      JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(line))
    )
    if (parsed.success) {
      return { worktreeId: parsed.data.worktreeId, loginShell: parsed.data.loginShell === true }
    }
  } catch {
    // Not UTF-8 JSON; refused below like any other malformed header.
  }
  throw new Error('loftd_migration_shell_history_header_invalid')
}
