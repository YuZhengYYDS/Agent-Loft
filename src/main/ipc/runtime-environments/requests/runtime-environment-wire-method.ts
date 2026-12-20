import {
  hasLegacyWireMethod,
  rpcMethodForPeer
} from '../../../../shared/remote-runtime/protocol/loft-wire-names'
import { getRuntimeEnvironmentStatus } from '../status/runtime-environment-status-probe'

export { currentWireResponse } from '../../../../shared/remote-runtime/protocol/loft-wire-names'

/** The name a renamed method has on this host: a 1.7.x host still serves the old one (M7). */
export async function runtimeEnvironmentWireMethod(
  userDataPath: string,
  selector: string,
  method: string,
  timeoutMs?: number
): Promise<string> {
  if (!hasLegacyWireMethod(method)) {
    return method
  }
  try {
    // Observe only: choosing a name must not wake or reconnect a host the call itself would not.
    const status = await getRuntimeEnvironmentStatus(userDataPath, selector, timeoutMs, {
      observeOnly: true
    })
    return status.ok ? rpcMethodForPeer(method, status.result.capabilities) : method
  } catch {
    // Unread status: the 1.8.0 name, and the call reports the host as any other call would.
    return method
  }
}
