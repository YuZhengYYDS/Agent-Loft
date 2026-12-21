import type { CommandSpec } from '../discovery/command-spec'
import { LOCAL_COMMAND_FLAGS } from '../arguments/args'

export const AGENT_HOOK_COMMAND_SPECS: CommandSpec[] = [
  {
    path: ['agent', 'hooks', 'prepare-codex'],
    summary: "Prepare a WSL pane's Agent Loft-managed Codex home before a shell launch",
    usage: 'agent-loft agent hooks prepare-codex',
    allowedFlags: [...LOCAL_COMMAND_FLAGS]
  },
  {
    path: ['agent', 'hooks', 'status'],
    summary: 'Show whether Agent Loft-managed agent status hooks are enabled',
    usage: 'agent-loft agent hooks status [--json]',
    allowedFlags: [...LOCAL_COMMAND_FLAGS],
    examples: ['agent-loft agent hooks status', 'agent-loft agent hooks status --json']
  },
  {
    path: ['agent', 'hooks', 'off'],
    summary: 'Disable Agent Loft-managed agent status hooks and remove local hook entries',
    usage: 'agent-loft agent hooks off [--json]',
    allowedFlags: [...LOCAL_COMMAND_FLAGS],
    examples: ['agent-loft agent hooks off']
  },
  {
    path: ['agent', 'hooks', 'on'],
    summary: 'Enable Agent Loft-managed agent status hooks',
    usage: 'agent-loft agent hooks on [--json]',
    allowedFlags: [...LOCAL_COMMAND_FLAGS],
    examples: ['agent-loft agent hooks on']
  }
]
