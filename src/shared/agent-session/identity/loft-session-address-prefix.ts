// A leaf with no imports, so the CLI entry can spell a session address without the codec's zod graph.
import { LEGACY_SESSION_ADDRESS } from '../../legacy/orca-persisted-names'
export const LOFT_SESSION_ADDRESS_PREFIX = 'agent_loft_session_id:'

// legacy-read: data written by Agent Loft <=1.6.5
export const LEGACY_SESSION_ADDRESS_PREFIX = LEGACY_SESSION_ADDRESS

// Syntax only. Callers must still validate the id and resolve ownership.
export function hasSessionAddressPrefix(
  value: string | null | undefined
): value is `agent_loft_session_id:${string}` | `${typeof LEGACY_SESSION_ADDRESS}${string}` {
  return (
    !!value &&
    (value.startsWith(LOFT_SESSION_ADDRESS_PREFIX) ||
      value.startsWith(LEGACY_SESSION_ADDRESS_PREFIX))
  )
}
