import type { CommandSpec } from '../discovery/command-spec'
import { CLI_GLOBAL_FLAGS as GLOBAL_FLAGS } from '../../shared/cli/cli-argument-boundary'

export const PAIR_COMMAND_SPECS: CommandSpec[] = [
  {
    path: ['pair'],
    summary:
      'Pair another Agent Loft with the Agent Loft already running here, without restarting it',
    usage: 'agent-loft pair [--address <host>] [--grant-desktop-control] [--rotate] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'address', 'grant-desktop-control', 'rotate'],
    notes: [
      'Asks the Agent Loft running for this profile (desktop app, `agent-loft serve`, or its service) for a pairing offer. Nothing restarts and existing clients stay connected.',
      'Prints an access link for another Agent Loft (Settings → Remote Agent Loft Servers → Add Server).',
      '--address is the host or IP the client should dial, such as a Tailscale address. Without it Agent Loft picks this machine’s default LAN address.',
      'The first network pairing makes a loopback-only Agent Loft listen on every interface, as pairing from the desktop app does. An Agent Loft started on a fixed address (`agent-loft serve --bind`, or an SSH-managed server) keeps it.',
      'An unused offer is reused until --rotate replaces it. After Agent Loft restarts it can’t be printed again, so a new one is made and the earlier link keeps working until --rotate. Clients that already paired keep their access.',
      'Use `agent-loft pair devices` to find the device ID and `agent-loft pair revoke <id>` to remove access.',
      "--grant-desktop-control lets Agent Loft drive this machine's desktop (agent-loft computer) for the paired Agent Loft. Off, Agent Loft won't do it for the client; anything with a terminal here can.",
      'Paired clients can’t create offers through Agent Loft, but anything with a terminal here can. Revoking a paired client also revokes links made from terminals it opened.'
    ],
    examples: [
      'agent-loft pair',
      'agent-loft pair --address 100.64.1.20',
      'agent-loft pair --rotate --json'
    ]
  },
  {
    path: ['pair', 'devices'],
    summary: 'List paired devices and access links on this Agent Loft server',
    usage: 'agent-loft pair devices [--json]',
    allowedFlags: [...GLOBAL_FLAGS],
    notes: [
      'Run as the user running Agent Loft on the server. A paired connection cannot manage access.'
    ]
  },
  {
    path: ['pair', 'revoke'],
    summary: 'Revoke access for a device or access link by ID',
    usage: 'agent-loft pair revoke <id> [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'device-id'],
    positionalArgs: ['device-id'],
    destructive: true,
    notes: [
      'Run as the user running Agent Loft on the server. Use an ID from `agent-loft pair devices`.',
      'Revocation immediately disconnects the device and revokes any links it created.'
    ]
  }
]
