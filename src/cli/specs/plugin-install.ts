import type { CommandSpec } from '../discovery/command-spec'
import { CLI_GLOBAL_FLAGS as GLOBAL_FLAGS } from '../../shared/cli/cli-argument-boundary'

const EXIT_CODES_NOTE =
  'Exit codes: 0 ok, 1 error, 3 approval is needed (approval_required or approval_stale).'

const APPROVE_NOTE =
  'Content-only plugins (themes, icons, syntaxes, translations) install and enable without approval. Anything that runs code or acts in Agent Loft fails with approval_required before anything is written; it lists what it would be granted, why, the publisher and repository, and the exact command to re-run with --approve <fingerprint>, which is bound to that plugin, version, files and access.'

export const PLUGIN_INSTALL_COMMAND_SPECS: CommandSpec[] = [
  {
    path: ['plugin', 'install'],
    summary: 'Install a plugin from a local folder',
    usage: 'agent-loft plugin install <dir> [--approve <fingerprint>] [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'source', 'approve'],
    positionalArgs: ['source'],
    notes: [APPROVE_NOTE, EXIT_CODES_NOTE],
    examples: ['agent-loft plugin install ./my-plugin']
  },
  {
    path: ['plugin', 'uninstall'],
    summary: 'Remove an installed plugin',
    usage: 'agent-loft plugin uninstall <plugin-key> [--json]',
    allowedFlags: [...GLOBAL_FLAGS, 'plugin'],
    positionalArgs: ['plugin'],
    notes: [
      'Never needs approval. Removes its files, approval and theme choices. Bundled plugins can only be disabled; development folders use `agent-loft plugin dev unload`.'
    ],
    examples: ['agent-loft plugin uninstall acme.notes-panel']
  }
]
