export const ORCAD_PAIRING_REPAIR_FAILED_CODE = 'loftd_pairing_repair_failed'

export class LoftdManagedPairingRepairFailedError extends Error {
  readonly code = ORCAD_PAIRING_REPAIR_FAILED_CODE
  constructor(reason: string) {
    super(
      `${ORCAD_PAIRING_REPAIR_FAILED_CODE}: the Agent Loft server on this host no longer accepts this ` +
        `computer, and Agent Loft couldn't pair with it again over SSH: ${reason}. Nothing on the host ` +
        `was stopped; its terminals can't be verified until Agent Loft pairs again. Connect again to retry.`
    )
    this.name = 'LoftdManagedPairingRepairFailedError'
  }
}
