// Reviewed exceptions for loft-env-read-sites.test.ts. Add one only with the reason it is safe.
// Every place that reads an ORCA_* variable which withAgentLoftEnv renames on macOS and Linux.
export type ReadStatus =
  | 'fallback' // reads AGENT_LOFT_X too
  | 'adopted' // Node code: main mirrors AGENT_LOFT_* into ORCA_* at start, the CLI adopts them
  | 'preamble' // generated hook script: withAgentLoftEnvPreamble fills ORCA_X from AGENT_LOFT_X
  | 'self' // set in the same script or process before it is read
  | 'own-env' // a child the app or CLI starts with an env it builds, never renamed
  | 'windows' // runs only on Windows, which exports both names
  | 'tooling' // build, CI, dev or test tooling; never runs under an env the app hands out
  | 'unshipped' // not in the Agent Loft bundle
  | 'not-env' // a shell or script variable, or a name that is not one of ours
  | 'missing'

export type ReadSite = {
  file: string
  line: number
  name: string
  form: string
  status: ReadStatus
  why?: string
}

const TOOLING =
  /^(?!src\/|resources\/|native\/|packaging\/macos-cli$|packaging\/windows\/)|\.(test|spec|eval)\.|test-harness|__tests__\/|__fixtures__\/|\/testing\/|\/fixtures?\/|\.fixture\.|test-fixture|-fixtures\/|e2e|\.d\.ts$|^native\/[^/]+\/tests?\//
const WINDOWS =
  /^packaging\/windows\/|^native\/windows-|\.(ps1|cmd|bat|nsh)$|^src\/wsl-guest\/|(^|[/-])wsl[-/]|windows_conpty\.rs$|windows-/
// Built bundles carry their own copies of source that is scanned where it lives.
export const BUNDLED = /^resources\/plugins\/declarative\/|\.min\.js$/

// Reviewed: where a generated text reads an ORCA_* name without the new one, and why that is safe.
export const REVIEWED: Record<
  string,
  { status: ReadStatus; why: string; names?: string[]; forms?: string[] }
> = {
  ...Object.fromEntries(
    [
      'src/main/agent-hooks/installation/scripts/hook-post-command.ts',
      'src/main/agent-hooks/installation/scripts/hook-process-capture.ts',
      'src/main/agent-hooks/installation/scripts/hook-stdin-contract.ts',
      'src/main/agent-hooks/installation/scripts/posix-hook-curl-config.ts',
      'src/main/antigravity/hook-script.ts',
      'src/main/antigravity/tui-state-script.ts',
      'src/main/claude/hooks/claude-hook-decision-script.ts',
      'src/main/claude/hooks/hook-script.ts',
      'src/main/claude/hooks/statusline-script.ts',
      'src/main/codex/hooks/definitions/codex-hook-script.ts',
      'src/main/command-code/command-code-managed-script.ts',
      'src/main/copilot/copilot-managed-script.ts',
      'src/main/cursor/hook-script.ts',
      'src/main/devin/hook-service.ts',
      'src/main/droid/hook-service.ts',
      'src/main/dsh/hook-service.ts',
      'src/main/gemini/hook-service.ts',
      'src/main/grok/grok-hook-script.ts',
      'src/main/jcode/hook-service.ts',
      'src/main/kimi/hook-service.ts',
      'src/main/kiro/hook-service.ts',
      'src/main/muse/hook-service.ts',
      'src/main/zcode/hook-service.ts'
    ].map((file) => [
      file,
      {
        status: 'preamble' as const,
        why: 'written through writeManagedScript*, which adds the preamble'
      }
    ])
  ),
  'src/main/codex/history/shared-store/codex-thread-lock-probe-scripts.ts': {
    status: 'own-env',
    why: 'probe the app spawns with the env it builds'
  },
  'src/cli/plugins/authoring/plugin-panel-check-script.ts': {
    status: 'own-env',
    why: 'check the CLI spawns with the env it builds'
  },
  'src/main/managed-server/host-state/orcad-state-mutation-owner-record.ts': {
    status: 'self',
    why: 'orca_state_group sets it in the same remote command (orcad-state-snapshot.ts)',
    names: ['ORCA_STATE_MUTATION_GROUP']
  },
  'src/main/window/clipboard/clipboard-file-copy.ts': {
    status: 'own-env',
    why: 'Windows clipboard helper the app spawns with both names'
  },
  'src/main/runtime/orchestration/workers/launch/setup-completion-signal.ts': {
    status: 'windows',
    why: 'the PowerShell branch runs only for Windows setup runners'
  },
  'src/shared/orchestration/workers/dispatch-brief-pointer.ts': {
    status: 'windows',
    why: 'managedWindowsCliSetup runs on Windows hosts'
  },
  'src/shared/cli/orca-cli-display-command.ts': {
    status: 'not-env',
    why: 'pattern that recognizes commands 1.6.5 wrote; never run',
    names: ['ORCA_CLI_COMMAND']
  },
  'resources/darwin/bin/orca': {
    status: 'unshipped',
    why: 'packaging/bundle.py deletes it; bin/agent-loft is packaging/macos-cli'
  },
  'resources/linux/bin/orca-ide': {
    status: 'unshipped',
    why: 'Agent Loft builds macOS and Windows only'
  },
  'resources/plugins/launch/stablyai.orca-multipass-recipes/recipes/ubuntu-lts.json': {
    status: 'own-env',
    why: 'recipe commands get buildRecipeEnv, which is never renamed; the bundle is replaced by agent-loft-multipass-recipes'
  },
  'src/main/runtime/terminal/launch/claude-agent-teams-shim-env.ts': {
    status: 'preamble',
    why: 'the tmux shim is written through withAgentLoftEnvPreamble',
    names: ['ORCA_AGENT_TEAMS_SHIM_BIN']
  },
  'src/shared/agent-launch/startup/hermes-startup-query.ts': {
    status: 'windows',
    why: 'PowerShell startup shell, used only on Windows hosts'
  },
  'src/shared/agent-session/lifecycle/launch/agent-session-setup-commands.ts': {
    status: 'windows',
    why: 'PowerShell startup shell, used only on Windows hosts'
  },
  'src/shared/agent-launch/startup/omp-fresh-launch.ts': {
    status: 'windows',
    why: 'cmd and PowerShell startup shells (Windows only) and recognizers of persisted commands; POSIX reads the new name'
  },
  'src/shared/agent-launch/startup/setup-agent-sequencing.ts': {
    status: 'windows',
    why: 'the PowerShell gate runs only for Windows setup runners',
    forms: ['powershell']
  },
  'src/shared/agent-launch/startup/codex-startup-image-command.ts': {
    status: 'windows',
    why: 'PowerShell startup shell, used only on Windows hosts',
    forms: ['powershell']
  },
  'src/shared/loft-env.ts': { status: 'fallback', why: 'the read helpers, which emit both names' },
  'src/main/bots/bot-tools-pi.ts#envName': {
    status: 'fallback',
    why: 'reads agentLoftEnvName(envName) first and deletes both'
  },
  'src/main/pi/managed-extensions/prefill-extension-source.ts#envVar': {
    status: 'fallback',
    why: 'reads loftVar first and deletes both'
  },
  'src/main/pi/managed-extensions/prefill-extension-source.ts#loftVar': {
    status: 'fallback',
    why: 'the AGENT_LOFT_* name'
  },
  'src/main/pi/managed-extensions/agent-status/agent-status-handler-source.ts#ownerEnv': {
    status: 'self',
    why: 'owner marker the extension sets in its own process'
  },
  'src/shared/agent-hook-listener/transport/agent-hook-scrub-safe-env.ts#source': {
    status: 'preamble',
    why: 'prologue lines of hook scripts, which get the preamble'
  },
  'src/shared/agent-hook-listener/transport/agent-hook-scrub-safe-env.ts#alias': {
    status: 'preamble',
    why: 'prologue lines of hook scripts, which get the preamble'
  },
  'src/main/managed-server/install/orcad-remote-launch.ts#name': {
    status: 'not-env',
    why: 'launch assignments; keep-existing reads only GLIBC_TUNABLES'
  },
  'src/main/ssh/remote-host/ssh-host-proxy-environment.ts#key': {
    status: 'not-env',
    why: 'proxy variables'
  },
  'src/shared/ai-vault/resume/ai-vault-resume-command.ts#homeEnv.name': {
    status: 'not-env',
    why: 'CODEX_HOME, KIRO_HOME or DSH_HOME'
  },
  'src/shared/shell/launch/agents/codex-shell-function.ts#key': {
    status: 'not-env',
    why: 'CODEX_COMMAND_IDENTITY_ENV_KEYS, which are AGENT_LOFT_* names'
  },
  'src/main/pi/managed-extensions/titlebar-extension-source.ts': {
    status: 'self',
    why: 'marker the extension sets in its own process',
    names: ['ORCA_PI_TITLE_MARKER_OWNED']
  }
}

export function pathStatus(file: string): ReadStatus | null {
  if (TOOLING.test(file)) {
    return 'tooling'
  }
  if (WINDOWS.test(file)) {
    return 'windows'
  }
  return null
}
