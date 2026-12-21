import { isLoftSessionId, type LoftSessionId } from './loft-session-address'

/** A literal Agent Loft session id for a test, checked by the same predicate production uses. */
export function testLoftSessionId(id: string): LoftSessionId {
  if (!isLoftSessionId(id)) {
    throw new Error(`Not an Agent Loft session id: ${id}`)
  }
  return id
}
