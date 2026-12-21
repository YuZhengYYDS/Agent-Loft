import type { CommandSpec } from '../discovery/command-spec'
import { CLI_GLOBAL_FLAGS as GLOBAL_FLAGS } from '../../shared/cli/cli-argument-boundary'

export const PORTS_COMMAND_SPECS: CommandSpec[] = [
  {
    path: ['ports'],
    summary: 'List the listening ports Agent Loft detected for a workspace',
    usage: 'agent-loft ports [--worktree <selector>] [--all] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'worktree', 'all'],
    notes: [
      'Defaults to the Agent Loft workspace that contains the current directory.',
      'Scans the host the workspace runs on and lists the ports Agent Loft tied to it, by process working directory (match=cwd) or command line (match=command).',
      '--all lists every listener found on that host, including other workspaces and processes Agent Loft could not tie to one. A native folder workspace needs --all, because Agent Loft does not tie ports to folders.',
      'url is the address the dev server printed in an Agent Loft terminal; it is missing when Agent Loft did not see one.'
    ],
    examples: [
      'agent-loft ports',
      'agent-loft ports --worktree branch:feature/login --json',
      'agent-loft ports --all',
      "agent-loft ports --json | jq -r '.result.ports[0].advertisedUrl'"
    ]
  }
]
