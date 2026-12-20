import { createHash } from 'node:crypto'
import {
  LEGACY_CLAUDE_PROMPT_UUID_DOMAIN,
  LEGACY_CLAUDE_SESSION_UUID_PREFIX
} from '../../../../shared/legacy/orca-persisted-names'

/** A stable UUID (v4 layout) for the Claude conversation behind an Orca chat. */
export function claudeSessionIdForOrcaSession(
  sessionId: string,
  clearOperationId?: string
): string {
  return stableUuid(
    clearOperationId
      ? `${LEGACY_CLAUDE_SESSION_UUID_PREFIX}${sessionId}:context-clear:${clearOperationId}`
      : `${LEGACY_CLAUDE_SESSION_UUID_PREFIX}${sessionId}`
  )
}

/** Stable across retries so a rewind always names the same conversation. */
export function claudeSessionIdForRewind(sessionId: string, rewindOperationId: string): string {
  return stableUuid(`${LEGACY_CLAUDE_SESSION_UUID_PREFIX}${sessionId}:rewind:${rewindOperationId}`)
}

/** Fresh submissions have fresh keys; only provably unwritten input may reuse one. */
export function claudePromptUuidForSubmission(
  sessionId: string,
  submissionItemKey: string
): string {
  return stableUuid(
    JSON.stringify([LEGACY_CLAUDE_PROMPT_UUID_DOMAIN, sessionId, submissionItemKey])
  )
}

function stableUuid(identity: string): string {
  const bytes = createHash('sha256').update(identity).digest().subarray(0, 16)
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80
  const hex = bytes.toString('hex')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}
