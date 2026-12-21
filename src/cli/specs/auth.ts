import type { CommandSpec } from '../discovery/command-spec'
import { CLI_GLOBAL_FLAGS as GLOBAL_FLAGS } from '../../shared/cli/cli-argument-boundary'

// Separate from `agent-loft account` (agent accounts): this is the host's own Agent Loft account.
export const AUTH_COMMAND_SPECS: CommandSpec[] = [
  {
    path: ['auth', 'login'],
    summary: "Sign this host's Agent Loft in to your connected account",
    usage: 'agent-loft auth login [--org <id|name>] [--switch] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'org', 'switch'],
    notes: [
      'Prints a link to open in any browser, and a code. Sign in there, check the page shows the same code, and approve; nothing is pasted back.',
      'The running Agent Loft on this host keeps the sign-in; this command never writes it. Start Agent Loft on this host first.',
      '--switch replaces an account that is already signed in. --org picks the organization when you belong to more than one.'
    ],
    examples: [
      'agent-loft auth login',
      'agent-loft auth login --org Acme',
      'agent-loft auth login --switch'
    ]
  },
  {
    path: ['auth', 'status'],
    summary: "Show which connected account this host's Agent Loft is signed in to",
    usage: 'agent-loft auth status [--json]',
    allowedFlags: [...GLOBAL_FLAGS],
    notes: ['Exits 0 when signed in and 1 otherwise.'],
    examples: ['agent-loft auth status']
  },
  {
    path: ['auth', 'logout'],
    summary: "Sign this host's Agent Loft out of its connected account",
    usage: 'agent-loft auth logout [--json]',
    allowedFlags: [...GLOBAL_FLAGS],
    examples: ['agent-loft auth logout']
  }
]
