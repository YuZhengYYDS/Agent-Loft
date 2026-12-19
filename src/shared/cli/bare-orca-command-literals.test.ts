import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { COMMAND_SPECS } from '../../cli/specs'

// macOS ships only `agent-loft`; a command built as `orca <subcommand>` cannot be run there.
const ROOT = path.resolve(__dirname, '../..')
const SCANNED = ['main', 'shared', 'preload', 'renderer/src', 'cli']
// Help specs are rewritten to the invoked name when printed.
const SKIPPED = /\.test\.|__tests__|fixture|\/evals?\/|-eval\/|^cli\/(specs|discovery)\//

const RPC_TEXT = 'RPC error or nextSteps text: the CLI rewrites a backticked `orca` to its own name'

/** File → [uses, why]. Uses must match exactly, so a new one in a listed file still fails. */
const KEPT: Record<string, [number, string]> = {
  'shared/agent-launch/catalog/tui-agent-config.ts': [
    1,
    'Linux SSH/headless launchCmd; macOS uses launchCmdByPlatform.darwin'
  ],
  'shared/remote-runtime/orcad-lifecycle/orcad-stale-lock-reclaim.ts': [
    1,
    'names the server process on SSH hosts'
  ],
  'main/orcad/serve-startup/orcad-local-serve-selection.ts': [1, 'log prefix'],
  'main/orcad/instance-lock/orcad-lock-clone-machine.ts': [1, 'SSH servers run `orca serve`'],
  'main/managed-server/lifecycle/orcad-managed-runtime-context.ts': [1, 'WSL hosts (Windows only)'],
  'main/mcp-servers/mcp-server-set-key-secret.ts': [1, 'HKDF info string; must not change'],
  'main/bots/bot-look-around-policy.ts': [1, 'matches parsed command names'],
  'main/runtime/agent-session/environment/host-account-sign-in-flows.ts': [1, RPC_TEXT],
  'shared/rpc-contract/agent-conversation-params.ts': [1, RPC_TEXT],
  'main/plugins/view/plugin-view-editor-shot.ts': [1, RPC_TEXT],
  'main/plugins/view/plugin-view-target.ts': [2, RPC_TEXT],
  'main/plugins/view/plugin-shot-policy.ts': [1, RPC_TEXT],
  'main/plugins/view/plugin-view-replay-shot.ts': [1, RPC_TEXT],
  'main/plugins/development/plugin-dev-panel-request.ts': [5, RPC_TEXT],
  'main/runtime/browser/client-pages/browser-client-page-refusal-copy.ts': [4, RPC_TEXT],
  'main/runtime/integrations/automations/runtime-automation-target.ts': [1, RPC_TEXT],
  'main/runtime/integrations/linear/runtime-linear-comment-lookup-commands.ts': [1, RPC_TEXT],
  'main/runtime/integrations/linear/runtime-linear-project-write-commands.ts': [2, RPC_TEXT],
  'main/runtime/integrations/linear/runtime-linear-state-commands.ts': [2, RPC_TEXT],
  'main/runtime/integrations/linear/runtime-linear-team-write-commands.ts': [1, RPC_TEXT],
  'main/runtime/integrations/linear/runtime-linear-comment-commands.ts': [1, RPC_TEXT],
  'main/runtime/integrations/linear/runtime-linear-save-commands.ts': [2, RPC_TEXT],
  'main/runtime/integrations/linear/runtime-linear-label-write-commands.ts': [1, RPC_TEXT],
  'main/runtime/rpc/methods/connector-react.ts': [1, RPC_TEXT],
  'main/runtime/rpc/methods/connector-act.ts': [1, RPC_TEXT],
  'main/runtime/workspaces/lineage/runtime-worktree-lineage-resolution.ts': [1, RPC_TEXT],
  'main/runtime/workspaces/lineage/worktree-id-requires-full-path-error.ts': [1, RPC_TEXT],
  'main/runtime/workspaces/lineage/runtime-lineage-error.ts': [1, RPC_TEXT],
  'main/runtime/workspaces/catalog/workspace-selector-candidates.ts': [1, RPC_TEXT],
  'main/runtime/browser-host/commands/browser-host-page-command-admission.ts': [2, RPC_TEXT],
  'main/runtime/terminal/launch/terminal-split-retry.ts': [1, RPC_TEXT],
  'main/emulator/android/android-input-commands.ts': [1, RPC_TEXT],
  'main/linear/issues/context/workspace-selector-resolution.ts': [1, RPC_TEXT],
  'main/linear/issues/context/read-issue-context.ts': [1, RPC_TEXT],
  'main/google/google-docs.ts': [2, RPC_TEXT],
  'main/google/google-api-client.ts': [1, RPC_TEXT],
  'main/google/google-calendar-attendees.ts': [1, RPC_TEXT],
  'main/google/google-gmail-ref.ts': [2, RPC_TEXT],
  'main/google/google-drive-files.ts': [4, RPC_TEXT],
  'main/google/google-gmail-write.ts': [3, RPC_TEXT],
  'main/google/gmail-mime-message.ts': [1, RPC_TEXT],
  'main/google/google-gmail-read.ts': [1, RPC_TEXT],
  'main/google/google-drive-read.ts': [2, RPC_TEXT],
  'main/google/google-calendar-read.ts': [3, RPC_TEXT],
  'main/google/google-calendar-event-target.ts': [1, RPC_TEXT],
  'main/google/google-setup-runs.ts': [1, RPC_TEXT],
  'main/connector-cloud/connector-ref-resolution.ts': [1, RPC_TEXT],
  'main/orcad/browser-providers/electron/electron-sidecar-method-routing.ts': [3, RPC_TEXT],
  'main/browser/agent-browser/command-queue/agent-browser-dialog-errors.ts': [4, RPC_TEXT],
  'main/browser/agent-browser/protocol/agent-browser-passthrough-arguments.ts': [1, RPC_TEXT],
  'main/skills/sharing/agent-skill-selection.ts': [2, RPC_TEXT]
}

function sourceFiles(): string[] {
  return SCANNED.flatMap((dir) =>
    readdirSync(path.join(ROOT, dir), { recursive: true, encoding: 'utf8' })
      .map((file) => path.posix.join(dir, file.split(path.sep).join('/')))
      .filter((file) => /\.tsx?$/.test(file) && !SKIPPED.test(file))
  )
}

function bareOrcaPatterns(): RegExp[] {
  const commands = [...new Set(COMMAND_SPECS.map((spec) => spec.path[0]))].join('|')
  // A quote opening a string right after code punctuation, e.g. launchCmd: 'orca claude-teams'.
  const opener = String.raw`(?:^\s*|(?:[=(:,\[?{]|\breturn|=>|\?\?|\|\|)\s*)`
  return [
    new RegExp(`${opener}['"\`](?=orca (?:${commands})\\b)`, 'g'),
    // Inline code in prose: "Run `orca plugin logs`".
    new RegExp(`\`(?=orca (?:${commands})\\b)`, 'g'),
    // argv arrays: ['orca', 'orchestration', ...].
    new RegExp(`['"](?=orca['"],\\s*['"](?:${commands})['"])`, 'g'),
    // Process launches: spawn('orca', [...]).
    /\b(?:spawn|spawnSync|execFile|execFileSync|execa|fork)\(\s*['"`](?=orca(?:-dev|-ide)?['"`])/g
  ]
}

/** File → the lines that start a command with bare orca, one entry per use. */
function bareOrcaUses(): Map<string, string[]> {
  const patterns = bareOrcaPatterns()
  const found = new Map<string, string[]>()
  for (const file of sourceFiles()) {
    const lines = readFileSync(path.join(ROOT, file), 'utf8').split('\n')
    lines.forEach((line, index) => {
      if (/^\s*(\/\/|\*|\/\*)/.test(line)) {
        return
      }
      // Patterns overlap on a template literal that starts with a command; count each position once.
      const starts = new Set(
        patterns.flatMap((pattern) =>
          [...line.matchAll(pattern)].map((match) => match.index + match[0].length)
        )
      )
      for (let use = 0; use < starts.size; use++) {
        found.set(file, [...(found.get(file) ?? []), `${file}:${index + 1}: ${line.trim()}`])
      }
    })
  }
  return found
}

describe('bare orca command literals', () => {
  it('builds commands with the platform CLI name instead of bare orca', () => {
    const found = bareOrcaUses()
    const unexpected = [...found].flatMap(([file, uses]) => uses.slice(KEPT[file]?.[0] ?? 0))
    expect(unexpected).toEqual([])
    const stale = Object.entries(KEPT)
      .filter(([file, [uses]]) => (found.get(file)?.length ?? 0) !== uses)
      .map(([file]) => `${file}: ${found.get(file)?.length ?? 0} uses`)
    expect(stale).toEqual([])
  })
})
