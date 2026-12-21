import type { NodeRuntimeTarget } from '../../../shared/node-runtime/node-runtime-pin'
import { resolveLoftdDeploymentTargetFacts } from '../install/loftd-deployment-target'
import { LoftdHostUnsupportedError } from '../../loftd/diagnostics/loftd-host-unavailable'
import type { LoftdHostTransport } from '../install/loftd-host-transport'
import { pinnedRuntimeTargetForHost } from '../install/pinned-runtime-host-target'
import type { RemoteHostPlatform } from '../../ssh/remote-host/ssh-remote-platform'

/** Lets a caller that knows the host kind add its own fix; the message is the one SSH shows. */
export class LoftdHostGlibcUnsupportedError extends LoftdHostUnsupportedError {
  constructor(target: string, glibc: string) {
    super(`No Agent Loft runtime supports ${target} with glibc ${glibc}.`)
  }
}

export async function resolveLoftdRuntimeTarget(options: {
  conn: LoftdHostTransport
  host: RemoteHostPlatform
  signal?: AbortSignal
  exec?: (command: string) => Promise<string>
}): Promise<NodeRuntimeTarget> {
  const facts = await resolveLoftdDeploymentTargetFacts(options)
  const target = pinnedRuntimeTargetForHost(facts)
  if (!target) {
    const glibc = facts.glibc ? `${facts.glibc.major}.${facts.glibc.minor}` : 'unknown'
    throw new LoftdHostGlibcUnsupportedError(facts.target, glibc)
  }
  return target
}
