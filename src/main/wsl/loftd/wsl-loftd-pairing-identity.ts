import { pairedRuntimeConnectionFromOffer } from '../../../shared/remote-runtime/pairing/paired-runtime-connection'
import { parsePairingCode } from '../../../shared/remote-runtime/pairing/pairing'
import type { PairingOffer } from '../../../shared/remote-runtime/pairing/mobile-relay-pairing-offer'
import type { ServeReadiness } from '../../server/serve-readiness'
import {
  LoftdManagedIdentityError,
  loftdIdentityRefusal,
  verifyLoftdPairingIdentity,
  type LoftdTunnelIdentity
} from '../../managed-server/lifecycle/loftd-managed-tunnel-identity'
import { tunneledLoftdPairingCode } from '../../managed-server/lifecycle/loftd-tunneled-pairing'
import { getPreferredPairingOffer } from '../../../shared/remote-runtime/host-catalog/runtime-environments'
import {
  buildWithPairingRepair,
  type ManagedLoftdPairingRecovery
} from '../../managed-server/lifecycle/loftd-managed-tunnel-pairing-recovery'
import type { WslLoftdLaunch } from './wsl-loftd-launch-contract'

/** The managed repair gate a refused enrolled token goes through, for one WSL host. */
export type WslLoftdPairingRecovery = Omit<ManagedLoftdPairingRecovery, 'ensure'> & {
  environmentId: string
}

/** Reconnect with enrolled token/pinned host key. Repair refusal once through the gate and verify the replacement; startup offers are for enrollment only. */
export async function resolveWslLoftdPairing(
  launch: Extract<WslLoftdLaunch, { outcome: 'ready' }>,
  localPort: number,
  paired: PairingOffer | null,
  verifyIdentity = verifyWslLoftdIdentity,
  recovery?: WslLoftdPairingRecovery
): Promise<string> {
  const verified = (offer: PairingOffer | null) =>
    verifyWslLoftdPairing(launch, localPort, offer, verifyIdentity)
  // First-time pairing has no enrolled token to repair.
  if (!recovery || !paired) {
    return verified(paired)
  }
  let pairingOffer = ''
  await withWslIdentityWording(launch.distro, () =>
    buildWithPairingRepair(
      {
        ...recovery,
        ensure: async (environment) => {
          pairingOffer = await verified(getPreferredPairingOffer(environment))
        }
      },
      recovery.environmentId,
      async () => {
        pairingOffer = await verified(paired)
      }
    )
  )
  return pairingOffer
}

/** An enrolled WSL host's proven refusal names WSL causes and fixes (#49180); a guess stays as it was. */
async function withWslIdentityWording(distro: string, run: () => Promise<unknown>): Promise<void> {
  try {
    await run()
  } catch (error) {
    const proven =
      error instanceof LoftdManagedIdentityError &&
      (error.sealed || error.kind === 'replaced-server')
    throw proven ? LoftdManagedIdentityError.wslHostServer(distro, error) : error
  }
}

async function verifyWslLoftdPairing(
  launch: Extract<WslLoftdLaunch, { outcome: 'ready' }>,
  localPort: number,
  paired: PairingOffer | null,
  verifyIdentity: typeof verifyWslLoftdIdentity
): Promise<string> {
  const pairingOffer = tunneledLoftdPairingCode(launch.readiness, localPort, paired)
  const identity = await verifyIdentity(pairingOffer, launch.readiness)
  // A reset, not a restart: the account's key differed before launch and the server serves another.
  if (identity.verdict === 'foreign' && launch.pairedKeyChanged && servesOtherKey(launch, paired)) {
    throw LoftdManagedIdentityError.wslHostKeyChanged(launch.distro, identity.detail)
  }
  if (identity.verdict === 'foreign' || identity.verdict === 'unpaired') {
    throw loftdIdentityRefusal(launch.port, identity)
  }
  if (identity.verdict === 'unreachable') {
    console.warn(
      `[wsl] Agent Loft server in ${launch.distro} did not answer its bridge: ${identity.detail}`
    )
  }
  return pairingOffer
}

/** False only when the server's own startup offer names the paired key; unknown counts as other. */
function servesOtherKey(
  launch: Extract<WslLoftdLaunch, { outcome: 'ready' }>,
  paired: PairingOffer | null
): boolean {
  const { pairing } = launch.readiness
  const served = pairing.available ? parsePairingCode(pairing.url)?.publicKeyB64 : undefined
  return !served || served !== paired?.publicKeyB64
}

/** Whether the server behind a WSL bridge is the loftd that published `readiness`. */
export async function verifyWslLoftdIdentity(
  pairingOffer: string,
  readiness: ServeReadiness
): Promise<LoftdTunnelIdentity> {
  const offer = parsePairingCode(pairingOffer)
  return offer
    ? verifyLoftdPairingIdentity(pairedRuntimeConnectionFromOffer(offer), {
        runtimeId: readiness.runtimeId || null
      })
    : {
        verdict: 'foreign',
        detail: 'The Agent Loft server in WSL published an invalid pairing offer.'
      }
}
