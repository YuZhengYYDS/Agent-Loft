// Reread readiness after unanswered tunnels: another desktop may have restarted loftd on a new port.
import type { KnownRuntimeEnvironment } from '../../../shared/remote-runtime/host-catalog/runtime-environments'
import type { LoftdManagedServing } from './loftd-managed-serving'
import type { LoftdManagedServingCheck } from './loftd-managed-tunnel-resume'
import type { ActiveLoftdTunnel } from './loftd-managed-tunnel-active'
import type { SshPortForwardManager } from '../../ssh/port-forwarding/ssh-port-forward'
import type { SshTarget } from '../../../shared/remote-runtime/ssh/ssh-types'
import type { LoftdManagedTunnelTargeting } from './loftd-managed-tunnel-target'

export type LoftdTunnelServing = LoftdManagedServing & { rebind?: true }

export async function checkManagedTunnelServing(input: {
  environment: KnownRuntimeEnvironment
  active: Map<string, ActiveLoftdTunnel>
  getTarget: (targetId: string) => SshTarget | null | undefined
  forwards: Pick<SshPortForwardManager, 'removeForwardAndWait'>
  ensureServing: LoftdManagedServingCheck | undefined
  readPublishedPort?: LoftdManagedTunnelTargeting['readPublishedPort']
}): Promise<LoftdTunnelServing> {
  const { environment, active: tunnels } = input
  const active = tunnels.get(environment.id)
  const target = active && input.getTarget(active.targetId)
  if (!active || !target || !input.ensureServing) {
    return {
      state: 'unverifiable',
      detail: 'The tunnel to this host’s Agent Loft server is not up.'
    }
  }
  const serving = await input.ensureServing({
    environment,
    target,
    connection: active.connection,
    remotePort: active.remotePort
  })
  const boundPort =
    serving.state === 'started'
      ? serving.boundPort
      : serving.state === 'unverifiable'
        ? ((await input.readPublishedPort?.({
            environment,
            target,
            connection: active.connection
          })) ?? null)
        : null
  if (boundPort === null || boundPort === active.remotePort) {
    return serving
  }
  if (tunnels.get(environment.id) === active) {
    tunnels.delete(environment.id)
  }
  await input.forwards.removeForwardAndWait(active.forwardId)
  return { ...serving, rebind: true }
}
