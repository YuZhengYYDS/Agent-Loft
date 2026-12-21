import type { CommandSpec } from '../discovery/command-spec'
import { CLI_GLOBAL_FLAGS as GLOBAL_FLAGS } from '../../shared/cli/cli-argument-boundary'

export const EXIT_CODES_NOTE =
  'Exit codes: 0 ok, 1 error, 2 the plugin is invalid (plugin_invalid), 3 approval is needed (approval_required or approval_stale).'

/** `agent-loft plugin dev inspect`; listed in PLUGIN_RUNTIME_COMMAND_SPECS. */
export const PLUGIN_DEV_INSPECT_COMMAND_SPEC: CommandSpec = {
  path: ['plugin', 'dev', 'inspect'],
  summary: "Open DevTools for a plugin's open panels and editors",
  usage: 'agent-loft plugin dev inspect <plugin-key> [--json]',
  allowedFlags: [...GLOBAL_FLAGS, 'plugin'],
  positionalArgs: ['plugin'],
  notes: [
    'Desktop app only: opens one detached DevTools window per open frame. Console errors and uncaught exceptions also reach `agent-loft plugin logs` without it.',
    EXIT_CODES_NOTE
  ],
  examples: ['agent-loft plugin dev inspect acme.notes']
}

/** `agent-loft plugin dev emit`; listed in PLUGIN_RUNTIME_COMMAND_SPECS. */
export const PLUGIN_DEV_EMIT_COMMAND_SPEC: CommandSpec = {
  path: ['plugin', 'dev', 'emit'],
  summary: "Fire a test event at a development plugin's worker and open panels",
  usage: 'agent-loft plugin dev emit <dir|plugin-key> <event> [--data <json>] [--json]',
  allowedFlags: [...GLOBAL_FLAGS, 'target', 'event', 'data'],
  positionalArgs: ['target', 'event'],
  notes: [
    "Runs the worker's `loft.events.on` handlers and the plugin's open panels' `loft.on` handlers without the real trigger, under the normal rules: the plugin must be an approved development plugin granted the event's capability. The worker hears it when it lists the event in contributes.events (it starts if it is not running); an open panel hears it once it has subscribed. It is refused when nothing listens.",
    "--data is the payload as JSON, checked against the event's schema (the host API reference lists them). An unknown event is refused with the list of events.",
    'Prints `{ pluginKey, event, delivered: { worker, panels } }`: whether the worker got it and how many open panels did. Handler errors go to `agent-loft plugin logs` and `agent-loft plugin dev watch`.',
    'Installed plugins are refused; load the folder with `agent-loft plugin dev load` first.'
  ],
  examples: [
    'agent-loft plugin dev emit . workspace.created --data \'{"workspaceId":"wt-1","kind":"worktree","path":"/repo","branch":"main"}\'',
    'agent-loft plugin dev emit acme.notes agent.status.changed --data \'{"workspaceId":null,"paneKey":"p1","state":"done","receivedAt":1}\' --json'
  ]
}

/** `agent-loft plugin dev hook`; listed in PLUGIN_RUNTIME_COMMAND_SPECS. */
export const PLUGIN_DEV_HOOK_COMMAND_SPEC: CommandSpec = {
  path: ['plugin', 'dev', 'hook'],
  summary: "Run a hook through a development plugin's worker and print what the chain decided",
  usage: 'agent-loft plugin dev hook <dir|plugin-key> <hook> --data <json> [--json]',
  allowedFlags: [...GLOBAL_FLAGS, 'target', 'event', 'data'],
  positionalArgs: ['target', 'event'],
  notes: [
    "Runs the worker's `loft.hooks.on` handlers with that plugin as the only one in the chain, under the same deadline and checks as a real hook; nothing in Agent Loft acts on the result. The plugin must be an approved development plugin listing the hook in contributes.hooks.",
    "--data is the hook's event as JSON (the host API reference lists them). Prints `{ pluginKey, event, decision }`, where decision is `{ kind: 'continue', event }` or `{ kind: 'deny', reason }`. A timeout or throw counts as passing and shows in `agent-loft plugin logs`."
  ],
  examples: [
    'agent-loft plugin dev hook . terminal.send --data \'{"terminalId":"t1","text":"rm -rf /","enter":true,"inputKind":"driving"}\''
  ]
}

/** `agent-loft plugin dev request`; listed in PLUGIN_RUNTIME_COMMAND_SPECS. */
export const PLUGIN_DEV_REQUEST_COMMAND_SPEC: CommandSpec = {
  path: ['plugin', 'dev', 'request'],
  summary: "Call a development plugin's worker handler the way a panel's plugin.request does",
  usage:
    'agent-loft plugin dev request <dir|plugin-key> <name> [--data <json>] [--panel <id>] [--timeout-ms <ms>] [--json]',
  allowedFlags: [...GLOBAL_FLAGS, 'target', 'name', 'data', 'panel', 'timeout-ms'],
  positionalArgs: ['target', 'name'],
  notes: [
    "Runs the handler the worker registered with `loft.panels.handle(name, …)` through the same bridge an open panel's `plugin.request` uses: the plugin must be an approved development plugin with `main`, and its worker starts if it is not running.",
    '--data is the input as JSON; without it the handler gets null, as `plugin.request(name)` sends. --panel sets the caller panel id the handler sees (default `agent-loft-cli`); --timeout-ms is how long the handler may take (default 30000, at most 120000).',
    "Prints `{ pluginKey, name, result }`. A handler error fails with `plugin_request_failed` and the worker's code in `requestCode` (`unknown_method` when nothing handles the name, `timeout`, `unavailable`, or the code the handler threw).",
    'Installed plugins are refused; load the folder with `agent-loft plugin dev load` first.'
  ],
  examples: [
    'agent-loft plugin dev request . count --data \'{"by":1}\'',
    'agent-loft plugin dev request acme.notes notes.list --json'
  ]
}
