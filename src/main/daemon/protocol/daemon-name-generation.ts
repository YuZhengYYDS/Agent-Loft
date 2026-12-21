import { PROTOCOL_VERSION } from './daemon-protocol-version'

// A 1.7.x daemon at protocol 74 or earlier may still run; names shared with it move only after.
export const LAST_LEGACY_NAMES_PROTOCOL_VERSION = 74

/** Whether a daemon of `protocolVersion` creates its pipes, units and ledger under Agent Loft names. */
export function daemonUsesLoftNames(protocolVersion: number = PROTOCOL_VERSION): boolean {
  return protocolVersion > LAST_LEGACY_NAMES_PROTOCOL_VERSION
}
