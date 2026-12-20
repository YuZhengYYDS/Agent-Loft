export type LoftdTunnelTransport = 'tcp_forward' | 'stdio_bridge'

const transports = new Map<string, LoftdTunnelTransport>()

export function rememberLoftdTunnelTransport(
  targetId: string,
  transport: LoftdTunnelTransport
): void {
  transports.set(targetId, transport)
}

export function knownLoftdTunnelTransport(targetId: string): LoftdTunnelTransport | null {
  return transports.get(targetId) ?? null
}
