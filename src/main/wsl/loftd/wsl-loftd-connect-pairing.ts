/** The pairing a WSL connect verifies its server with, and whether a refusal may be repaired. */
import type { PairingOffer } from '../../../shared/remote-runtime/pairing/mobile-relay-pairing-offer'
import type { WslLoftdConnectionDependencies } from './wsl-loftd-connection-types'
import type { WslLoftdConnectDeployOptions } from './wsl-loftd-launch-contract'
import { verifyWslLoftdIdentity, type WslLoftdPairingRecovery } from './wsl-loftd-pairing-identity'

/** A check that could not reach the server proves nothing; a strict connect saves nothing on it. */
export class WslLoftdIdentityUnverifiedError extends Error {
  constructor(distro: string, detail: string) {
    super(
      `Agent Loft couldn't confirm the server in ${distro} is this host's (${detail}). Nothing was ` +
        'changed. Try again in a moment.'
    )
    this.name = 'WslOrcadIdentityUnverifiedError'
  }
}

/** The deploy's options, and how a connect for a replaced distro pairs (R38). */
export type WslConnectPairingOptions = WslLoftdConnectDeployOptions & {
  intent?: unknown
  /** R38: the distro was replaced; its server enrolls from its startup offer, as an Add's does. */
  freshPairing?: boolean
  /** R38: only a server proven this host's may connect; an unanswered check refuses. */
  requireVerifiedIdentity?: boolean
}

/** Update/Force, a fresh pairing or a strict check needs its own connect, never a pending one's. */
export function joinsPendingConnect(options: WslConnectPairingOptions): boolean {
  return !options.intent && !options.freshPairing && !options.requireVerifiedIdentity
}

export async function wslConnectPairing(
  dependencies: Pick<
    WslLoftdConnectionDependencies,
    'getPairingOffer' | 'pairingRecovery' | 'verifyIdentity'
  >,
  connect: Pick<WslConnectPairingOptions, 'freshPairing' | 'requireVerifiedIdentity'>,
  options: {
    environmentId: string
    distro: string
    /** The pairing this desktop enrolled with, stored or live. */
    enrolled: () => Promise<PairingOffer | null>
  }
): Promise<{
  paired: PairingOffer | null
  recovery: WslLoftdPairingRecovery | undefined
  verifyIdentity: WslLoftdConnectionDependencies['verifyIdentity']
}> {
  const verify = dependencies.verifyIdentity ?? verifyWslLoftdIdentity
  const verifyIdentity: WslLoftdConnectionDependencies['verifyIdentity'] =
    connect.requireVerifiedIdentity
      ? async (pairingOffer, readiness) => {
          const identity = await verify(pairingOffer, readiness)
          if (identity.verdict === 'unreachable') {
            throw new WslLoftdIdentityUnverifiedError(options.distro, identity.detail)
          }
          return identity
        }
      : dependencies.verifyIdentity
  if (connect.freshPairing) {
    return { paired: null, recovery: undefined, verifyIdentity }
  }
  const { environmentId } = options
  const persisted = (await dependencies.getPairingOffer?.(environmentId)) ?? null
  return {
    paired: persisted ?? (await options.enrolled()),
    // Repair only persisted enrollment; an in-progress Add has no stored record to repair.
    recovery:
      persisted && dependencies.pairingRecovery
        ? { ...dependencies.pairingRecovery, environmentId }
        : undefined,
    verifyIdentity
  }
}
