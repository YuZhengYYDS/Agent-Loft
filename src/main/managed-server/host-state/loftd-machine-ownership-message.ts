// Say how to settle a shared home whose earlier server left no proof of its machine.
import { LOFTD_REMOTE_DIR } from '../install/remote-install-root'
import {
  ORCAD_MACHINE_CLAIM_FILENAME,
  LOFTD_MACHINE_CLAIM_SCHEMA_VERSION,
  type LoftdMachineOwnershipUnresolvedCause
} from './loftd-machine-home'

export function loftdMachineOwnershipUnresolvedMessage(
  machineKey: string,
  hostname: string | null,
  cause: LoftdMachineOwnershipUnresolvedCause = 'stopped-install'
): string {
  const claim = JSON.stringify({ schemaVersion: LOFTD_MACHINE_CLAIM_SCHEMA_VERSION, machineKey })
  const path = `~/${LOFTD_REMOTE_DIR}/${ORCAD_MACHINE_CLAIM_FILENAME}`
  const why =
    cause === 'stopped-install'
      ? 'that stopped server left no record of its own'
      : 'the older Agent Loft server there recorded only a hostname, which does not identify its machine'
  return (
    `Agent Loft can't tell which machine set up the Agent Loft server in ~/${LOFTD_REMOTE_DIR}: ` +
    `this home may be shared by several machines, and ${why}. ` +
    'If another machine set it up, connect to that one and run the command shown there. ' +
    `If ${hostname ?? 'this machine'} set it up, run this on it, then reconnect: ` +
    `mkdir -p ~/${LOFTD_REMOTE_DIR} && printf '%s' '${claim}' > ${path}`
  )
}
