import type {
  AiVaultAgent,
  AiVaultScanIssue,
  AiVaultSession
} from '../../../../shared/ai-vault/contracts/ai-vault-types'
import { extractString } from '../../../../shared/text/trimmed-string'
import { splitWorktreeIdForFilesystem } from '../../../../shared/worktree/id'
import type { TranscriptMessage } from '../../transcripts/session-transcript-consumers'

export type LoftJournalDiscoveryRow = {
  sessionId: string
  nativeId: string | null
  agent: AiVaultAgent
  cwd: string | null
  mtimeMs: number
  lastSequence: number
}

export type LoftJournalDiscoverValue = {
  rows: LoftJournalDiscoveryRow[]
  issues: AiVaultScanIssue[]
}

export type LoftJournalCaptureResume = {
  afterSequence: number
  prefixHash: string
}

export type LoftJournalCaptureValue = {
  session: AiVaultSession | null
  messages: TranscriptMessage[]
  mode: 'append' | 'replace'
  committedSequence: number
  prefixHash?: string
}

export type LoftJournalDiscoverRequest = {
  id: number
  kind: 'loftJournalDiscover'
  dbPath: string
  folderWorkspacePathsById?: Readonly<Record<string, string>>
}

export type LoftJournalParseRequest = {
  id: number
  kind: 'loftJournalParse'
  dbPath: string
  loftSessionId: string
  platform: NodeJS.Platform
  fullFirstUserPrompt?: boolean
  folderWorkspacePathsById?: Readonly<Record<string, string>>
}

export type LoftJournalCaptureRequest = {
  id: number
  kind: 'loftJournalCapture'
  dbPath: string
  loftSessionId: string
  platform: NodeJS.Platform
  folderWorkspacePathsById?: Readonly<Record<string, string>>
  resume?: LoftJournalCaptureResume
}

export type LoftJournalSqliteRequest =
  | LoftJournalDiscoverRequest
  | LoftJournalParseRequest
  | LoftJournalCaptureRequest

export type LoftJournalSqliteResponse =
  | {
      id: number
      ok: true
      kind: 'loftJournalDiscover'
      value: LoftJournalDiscoverValue
      maxSnapshotMs?: number
    }
  | {
      id: number
      ok: true
      kind: 'loftJournalParse'
      value: AiVaultSession | null
      maxSnapshotMs?: number
    }
  | {
      id: number
      ok: true
      kind: 'loftJournalCapture'
      value: LoftJournalCaptureValue
      maxSnapshotMs?: number
    }
  | { id: number; ok: false; error: string; maxSnapshotMs?: number }

export function isLoftJournalSqliteRequest(request: {
  kind: string
}): request is LoftJournalSqliteRequest {
  return (
    request.kind === 'loftJournalDiscover' ||
    request.kind === 'loftJournalParse' ||
    request.kind === 'loftJournalCapture'
  )
}

export function resolveLoftJournalRecordCwd(
  launchDirectory: string | null,
  workspaceId: string | null,
  workspaceKind: string | null,
  folderWorkspacePathsById?: Readonly<Record<string, string>>
): string | null {
  if (launchDirectory) {
    return launchDirectory
  }
  if (!workspaceId) {
    return null
  }
  if (workspaceKind === 'folder') {
    return extractString(folderWorkspacePathsById?.[workspaceId])
  }
  return splitWorktreeIdForFilesystem(workspaceId)?.worktreePath ?? null
}
