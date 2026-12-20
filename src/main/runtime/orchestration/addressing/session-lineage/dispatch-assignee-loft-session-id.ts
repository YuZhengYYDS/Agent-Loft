import {
  parseLoftSessionAddress,
  type LoftSessionId
} from '../../../../../shared/agent-session/identity/loft-session-address'
import { structuredWorkerLoftSessionIdForIncarnation } from '../../terminal-authority/structured-sessions/structured-worker-identity'
import { canonicalLoftSessionId } from './canonical-loft-session-id'

/** Resolve structured incarnations or chat addresses to bare session ids; PTYs have none. */
export function dispatchAssigneeLoftSessionId(assignee: {
  handle: string
  processIncarnation: string | null | undefined
}): LoftSessionId | null {
  const loftSessionId =
    structuredWorkerLoftSessionIdForIncarnation(assignee.processIncarnation) ??
    parseLoftSessionAddress(assignee.handle)
  return loftSessionId === null ? null : canonicalLoftSessionId(loftSessionId)
}
