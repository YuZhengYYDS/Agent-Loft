import { resolveEnvironment } from '../../../shared/remote-runtime/host-store/runtime-environment-store'
import type { LoftdManagedServing } from './loftd-managed-serving'
import { verifyManagedTunnelServing } from './loftd-managed-tunnel'

/** Return unverifiable on failures rather than throwing. */
export function verifyLoftdManagedServing(
  userDataPath: string,
  selector: string
): Promise<LoftdManagedServing> {
  return Promise.resolve()
    .then(async () => verifyManagedTunnelServing(await resolveEnvironment(userDataPath, selector)))
    .catch((error: unknown) => ({ state: 'unverifiable', detail: String(error) }))
}
