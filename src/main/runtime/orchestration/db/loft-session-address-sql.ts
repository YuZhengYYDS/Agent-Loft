import { LEGACY_SESSION_ADDRESS } from '../../../../shared/legacy/orca-persisted-names'
import { ORCA_SESSION_ADDRESS_PREFIX } from '../../../../shared/agent-session/identity/loft-session-address-prefix'

/** Format bare ids as session addresses (NULL stays NULL); never strip addresses and risk matching handles or Runs. */
export function loftSessionAddressSql(loftSessionIdSql: string): string {
  return `('${ORCA_SESSION_ADDRESS_PREFIX}' || ${loftSessionIdSql})`
}

/** The bare id a session address names, NULL for anything else; comparing ids lets the id index serve. */
// legacy-read: data written by Agent Loft <=1.6.5
export function loftSessionIdOfAddressSql(addressSql: string): string {
  return `(CASE WHEN substr(${addressSql}, 1, ${ORCA_SESSION_ADDRESS_PREFIX.length}) = '${ORCA_SESSION_ADDRESS_PREFIX}'
    THEN substr(${addressSql}, ${ORCA_SESSION_ADDRESS_PREFIX.length + 1})
    WHEN substr(${addressSql}, 1, ${LEGACY_SESSION_ADDRESS.length}) = '${LEGACY_SESSION_ADDRESS}' THEN substr(${addressSql}, ${LEGACY_SESSION_ADDRESS.length + 1}) END)`
}

// One bound address, two indexed lookups. Do not rewrite history, message bodies,
// provider handles or arbitrary strings containing a prefix.
// legacy-read: data written by Agent Loft <=1.6.5
export function mailboxBindingsSql(address: '?' | 'm.to_handle' | 'messages.to_handle'): string {
  return `(
  WITH address(value) AS (SELECT ${address}),
       parsed(id) AS (SELECT ${loftSessionIdOfAddressSql('value')} FROM address)
  SELECT value FROM address
  UNION ALL
  SELECT CASE WHEN substr(value, 1, ${LEGACY_SESSION_ADDRESS.length}) = '${LEGACY_SESSION_ADDRESS}'
    THEN '${ORCA_SESSION_ADDRESS_PREFIX}' ELSE '${LEGACY_SESSION_ADDRESS}' END || id
  FROM address, parsed WHERE length(id) BETWEEN 8 AND 128
    AND id NOT GLOB '*[^a-zA-Z0-9_-]*' AND id NOT GLOB 'term_*'
    AND id NOT GLOB 'structworker_*' AND instr(id, char(0)) = 0
)`
}

export const MAILBOX_BINDINGS_SQL = mailboxBindingsSql('?')
