import { hostMallocTunablesLaunchEnv } from '../../memory/host-malloc-tunables'
import type { LoftdHostTransport } from '../../managed-server/install/loftd-host-transport'

/** An older slot would leak GLIBC_TUNABLES to user shells, so only this build's own slot gets it. */
export function withOwnBuildLaunchEnv<T extends LoftdHostTransport>(
  conn: T,
  ownBuildVersion: () => string | null
): T {
  const loftdLaunchEnv: LoftdHostTransport['loftdLaunchEnv'] = async (launch) => [
    ...((await conn.loftdLaunchEnv?.(launch)) ?? []),
    ...(launch.fullVersion === ownBuildVersion() ? hostMallocTunablesLaunchEnv() : [])
  ]
  // Delegate rather than spread so prototype methods survive; #private fields would still need explicit forwarding.
  return Object.create(conn, { loftdLaunchEnv: { value: loftdLaunchEnv } })
}
