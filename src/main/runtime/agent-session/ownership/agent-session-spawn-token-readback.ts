/** Linux /proc exposes the child's PID-reuse-safe token even without recorded start time.
 * macOS/Windows return null: unavailable evidence proves neither liveness nor death. */

import { readFile } from 'node:fs/promises'
import type { AgentSessionProcessIdentity } from '../../../../shared/agent-session/lifecycle/agent-session-record'
import { LOFT_AGENT_SESSION_SPAWN_TOKEN_ENV } from '../../../../shared/agent-session/lifecycle/launch/agent-session-caller-env'
import { agentLoftEnvName } from '../../../../shared/loft-env'

export function spawnTokenFromEnvironBlock(
  block: string,
  variable: string = LOFT_AGENT_SESSION_SPAWN_TOKEN_ENV
): string | null {
  const entries = block.split('\0')
  // Agents started since 1.7.1 carry the AGENT_LOFT_* spelling.
  for (const name of [agentLoftEnvName(variable), variable]) {
    const entry = entries.find((candidate) => candidate.startsWith(`${name}=`))
    if (entry !== undefined) {
      const value = entry.slice(name.length + 1)
      return value.length > 0 ? value : null
    }
  }
  return null
}

export async function readEchoedAgentSessionSpawnToken(
  identity: AgentSessionProcessIdentity,
  platform: NodeJS.Platform = process.platform
): Promise<string | null> {
  if (platform !== 'linux') {
    return null
  }
  try {
    return spawnTokenFromEnvironBlock(await readFile(`/proc/${identity.pid}/environ`, 'utf-8'))
  } catch {
    return null
  }
}
