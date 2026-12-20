import type { ServeReadiness } from '../../server/serve-readiness'
import type { LoftRuntimeRpcServer } from '../../runtime/rpc/server/runtime-rpc'
import { buildServePairingReadiness } from '../../server/serve-pairing-readiness'
import type { LoftdHealth } from '../diagnostics/loftd-health'
import type { LoftdOptions } from './loftd-start-contract'

export async function buildLoftdServeReadiness(input: {
  options: LoftdOptions
  runtimeId: string
  rpc: Pick<LoftRuntimeRpcServer, 'getWebSocketEndpoint' | 'createPairingOffer'>
  collectHealth: () => Promise<LoftdHealth>
}): Promise<ServeReadiness> {
  return {
    runtimeId: input.runtimeId,
    ...(await buildServePairingReadiness(input.options, input.rpc)),
    // WSL CLI reconciliation runs only in desktop launch, so no repair is pending here.
    managedWslCliReconciliation: 'settled',
    // Deployers inspect readiness health to reject hosts whose terminal daemon is unavailable.
    health: await input.collectHealth()
  }
}
