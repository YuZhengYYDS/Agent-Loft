import { createHash } from 'node:crypto'
import { LEGACY_REMOTE_TERMINAL_CREATE_DOMAIN } from '../../../../shared/legacy/orca-persisted-names'

export function deriveRemoteRuntimeTerminalCreateHandle(
  clientIdentity: string,
  worktreeId: string,
  clientMutationId: string
): string {
  const digest = createHash('sha256')
    .update(LEGACY_REMOTE_TERMINAL_CREATE_DOMAIN)
    .update(clientIdentity)
    .update('\0')
    .update(worktreeId)
    .update('\0')
    .update(clientMutationId)
    .digest('hex')
  return `term_${digest.slice(0, 32)}`
}
