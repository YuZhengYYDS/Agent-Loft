import { isAgentSessionId } from './agent-session-id'
import { isTerminalHandle } from '../../terminal/terminal-handle-prefix'
import { LOFT_SESSION_ADDRESS_PREFIX, hasSessionAddressPrefix } from './loft-session-address-prefix'

/** Loft-minted structured session identity (record id/AGENT_LOFT_AGENT_SESSION_ID), never provider identity. Orchestration stores bare lineage-root ids after /clear,
 * not live replacement ids; derive mail spelling agent_loft_session_id:<id> alongside run:/dispatch: addresses.
 * Resolve execution location from records. PTYs have no id today; never use pane keys because later agents inherit panes. */

declare const loftSessionIdBrand: unique symbol
declare const loftSessionAddressBrand: unique symbol

/** A bare Agent Loft session id; only `isLoftSessionId` and `parseLoftSessionAddress` produce one. */
export type LoftSessionId = string & { readonly [loftSessionIdBrand]: true }
/** An `agent_loft_session_id:<id>` mail address; only `formatLoftSessionAddress` produces one. */
export type LoftSessionAddress = string & { readonly [loftSessionAddressBrand]: true }

export function isLoftSessionId(id: string): id is LoftSessionId {
  return isAgentSessionId(id) && !isTerminalHandle(id)
}

/** A plain random UUID; the agent is on the record, never in the ID. */
export function createLoftSessionId(randomUuid: () => string): LoftSessionId {
  const id = randomUuid()
  // Always true for a UUID; the check brands the id without a type assertion.
  if (!isLoftSessionId(id)) {
    throw new Error(`Not an Agent Loft session id: ${id}`)
  }
  return id
}

export function formatLoftSessionAddress(loftSessionId: LoftSessionId): LoftSessionAddress {
  const address = `${LOFT_SESSION_ADDRESS_PREFIX}${loftSessionId}`
  // Always true for a checked id; the check brands the address without a type assertion.
  if (!isLoftSessionAddress(address)) {
    throw new Error(`Not an Agent Loft session id: ${loftSessionId}`)
  }
  return address
}

/** The bare Agent Loft session id of an `agent_loft_session_id:<id>` address; anything else reads as null. */
export function parseLoftSessionAddress(address: string | null | undefined): LoftSessionId | null {
  if (!hasSessionAddressPrefix(address)) {
    return null
  }
  const id = address.slice(address.indexOf(':') + 1)
  return isLoftSessionId(id) ? id : null
}

export function canonicalSessionAddress(address: string): string {
  const id = parseLoftSessionAddress(address)
  return id ? formatLoftSessionAddress(id) : address
}

// Only bot chat selectors accept an outer chat: wrapper or a bare id.
export function parseBotChatSessionId(chat: string): LoftSessionId | null {
  const id = chat.startsWith('chat:') ? chat.slice('chat:'.length) : chat
  return parseLoftSessionAddress(id) ?? (isLoftSessionId(id) ? id : null)
}

function isLoftSessionAddress(address: string): address is LoftSessionAddress {
  return parseLoftSessionAddress(address) !== null
}
