import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { agentLoftEnvName, withAgentLoftEnv } from '../../../shared/loft-env'
import { getPosixCodexShellLaunchPreflight } from '../../../shared/shell/launch/agents/codex-shell-function'
import { CLAUDE_AGENT_VIEW_MOD_SOURCE } from '../../claude/agent-view/agent-view-mod-source'
import { getAmpPluginSource } from '../../amp/agent-status-plugin-source'
import { buildDaemonShellReadyWrapperFiles } from '../../daemon/shell-readiness/daemon-shell-ready-wrapper-fileset'
import { getPluginInitSource } from '../../hermes/hermes-managed-plugin-source'
import {
  getOpenCode2PluginSource,
  getOpenCodePluginSource
} from '../../opencode/status-hooks/plugin-source/status-plugin-module-source'
import { getOpenCode2TuiSource } from '../../opencode2/status-plugin-tui-source'
import { getPiAgentStatusExtensionSource } from '../../pi/managed-extensions/agent-status/agent-status-extension-source'
import { getPiPrefillExtensionSource } from '../../pi/managed-extensions/prefill-extension-source'
import { getPiTitlebarExtensionSource } from '../../pi/managed-extensions/titlebar-extension-source'
import { getShellLaunchConfig } from '../../providers/local-pty/local-pty-shell-ready'
import { buildLocalShellReadyWrapperFiles } from '../../providers/local-pty/local-pty-shell-ready-wrapper-fileset'
import { getFishXdgDataDirsLaunchEnv, getFishVendorConfSnippet } from './fish-xdg-data-dirs-handoff'
import { getPosixOmpShellWrapper } from './omp-shell-wrapper'
import { getFishShellReadyInitCommand } from './shell-templates'
import { createSequencedSetupAgentCommands } from '../../../shared/agent-launch/startup/setup-agent-sequencing'
import { withCodexStartupImageCommand } from '../../../shared/agent-launch/startup/codex-startup-image-command'
import { getOpenCodeStartupPromptSource } from '../../opencode/startup-prompts/opencode-startup-prompt-source'
import { PI_BOT_TOOLS_EXTENSION_SOURCE } from '../../bots/bot-tools-pi'
import { getPiBackgroundWorkBridgeSource } from '../../pi/rpc/background-work/rpc-background-work-bridge-source'
import { POSIX_PROVIDER_SUPERVISOR_SCRIPT } from '../../provider-process/provider-process-supervisor'
import { MCP_TOKEN_ENV } from '../../../shared/agent-session/lifecycle/launch/agent-session-caller-env'
import {
  RELAY_AUTHORIZATION,
  RELAY_TOKEN_ENV
} from '../../mcp-servers/terminal/codex-terminal-mcp-args'

// Set and read inside the extension's own process, or (the Hermes token) read from the session file the app writes.
const SELF_OWNED = new Set([
  'ORCA_PI_TITLE_MARKER_OWNED',
  'ORCA_PI_STATUS_OWNED',
  'ORCA_AGENT_SESSION_TOOL_TOKEN'
])

// Shell, fish, JS and Python ways of reading an environment variable.
const ENV_READ =
  /(?:\$\{?[+#]?|\$env:|set -q |process\.env(?:\.|\[['"])|env(?:\.get\(|\[)['"]|environ(?:\.get\(|\[)['"]|getenv\(['"])(ORCA_[A-Z0-9_]*[A-Z0-9])/g

function renamedLoftNames(names: Iterable<string>): string[] {
  return [...new Set(names)].filter(
    (name) => agentLoftEnvName(name) !== name && !SELF_OWNED.has(name)
  )
}

function unreadableNewNames(text: string): string[] {
  return renamedLoftNames([...text.matchAll(ENV_READ)].map((m) => m[1])).filter(
    (name) => !text.includes(agentLoftEnvName(name))
  )
}

describe('shell wrappers after withAgentLoftEnv(env, darwin)', () => {
  let home: string
  let userData: string
  const savedUserData = process.env.AGENT_LOFT_USER_DATA_PATH
  beforeAll(() => {
    home = mkdtempSync(join(tmpdir(), 'loft-env-home-'))
    userData = mkdtempSync(join(tmpdir(), 'loft-env-userdata-'))
    process.env.AGENT_LOFT_USER_DATA_PATH = userData
  })
  afterAll(() => {
    if (savedUserData === undefined) {
      delete process.env.AGENT_LOFT_USER_DATA_PATH
    } else {
      process.env.AGENT_LOFT_USER_DATA_PATH = savedUserData
    }
    rmSync(home, { recursive: true, force: true })
    rmSync(userData, { recursive: true, force: true })
  })

  // zsh keeps the parsed list; bash consumes it before user files, leaving the ready flag it set.
  it.each([
    [
      '/bin/zsh',
      'print -r -- "F=${(j:,:)_orca_shell_features}|${+ORCA_SHELL_FEATURES}${+AGENT_LOFT_SHELL_FEATURES}"',
      'F=history,markers,ready|00'
    ],
    [
      '/bin/bash',
      'printf "F=%s|%s%s\\n" "${__orca_ready_marker:-}" "${ORCA_SHELL_FEATURES+1}" "${AGENT_LOFT_SHELL_FEATURES+1}"',
      'F=1|'
    ]
  ])('%s still gets its feature list', (shell, probe, expected) => {
    const config = getShellLaunchConfig(shell, ['history', 'markers', 'ready'])
    const env = withAgentLoftEnv(
      {
        PATH: '/usr/bin:/bin',
        HOME: home,
        ...config.env,
        // Never let the wrapper hand back to the real user's startup files.
        AGENT_LOFT_ORIG_ZDOTDIR: home,
        ORCA_ORIG_ZDOTDIR: home
      },
      'darwin'
    )
    expect(Object.keys(env).filter((key) => key.startsWith('ORCA_'))).toEqual([])
    const interactive = shell.endsWith('bash') ? ['-i'] : []
    const run = spawnSync(shell, [...config.args!, ...interactive, '-c', probe], {
      env,
      cwd: home,
      encoding: 'utf8',
      timeout: 20_000
    })
    expect(run.stdout).toContain(`${expected}\n`)
  })

  it('fish reads the renamed XDG handoff', () => {
    const env = withAgentLoftEnv(getFishXdgDataDirsLaunchEnv('/W', '/usr/share'), 'darwin')
    expect(env.AGENT_LOFT_FISH_XDG_DATA_DIRS_PREFIX).toBe('/W/fish-xdg-data')
    expect(env).not.toHaveProperty('ORCA_FISH_XDG_DATA_DIRS_PREFIX')
    const snippet = getFishVendorConfSnippet()
    expect(snippet).toContain('set -q AGENT_LOFT_FISH_XDG_DATA_DIRS_PREFIX; or set -q')
    expect(snippet).toContain('set prefix "$AGENT_LOFT_FISH_XDG_DATA_DIRS_PREFIX"')
    expect(snippet).toContain('set -e -g AGENT_LOFT_FISH_XDG_DATA_DIRS_PREFIX')
  })
})

it('every generated script and extension can read the new name of each ORCA_ name it uses', () => {
  const generated: Record<string, string> = {
    ...Object.fromEntries(
      buildLocalShellReadyWrapperFiles('/W').map(([p, c]) => [`local ${p}`, c])
    ),
    ...Object.fromEntries(
      buildDaemonShellReadyWrapperFiles('/D').map(([p, c]) => [`daemon ${p}`, c])
    ),
    'fish -C init': getFishShellReadyInitCommand('M', true, true),
    'omp wrapper': getPosixOmpShellWrapper(),
    'codex function': getPosixCodexShellLaunchPreflight(),
    'pi prefill': getPiPrefillExtensionSource('pi'),
    'omp prefill': getPiPrefillExtensionSource('omp'),
    'pi status': getPiAgentStatusExtensionSource('pi'),
    'omp status': getPiAgentStatusExtensionSource('omp'),
    'pi titlebar': getPiTitlebarExtensionSource('pi'),
    'amp plugin': getAmpPluginSource(),
    'hermes plugin': getPluginInitSource(),
    'opencode plugin': getOpenCodePluginSource(),
    'opencode2 plugin': getOpenCode2PluginSource(),
    'opencode2 tui': getOpenCode2TuiSource().join('\n'),
    'claude agent view': CLAUDE_AGENT_VIEW_MOD_SOURCE,
    'opencode startup prompt': getOpenCodeStartupPromptSource(),
    'codex image (posix)': withCodexStartupImageCommand('/opt/bin/codex', 'posix'),
    'pi bot tools': PI_BOT_TOOLS_EXTENSION_SOURCE,
    'pi background work': getPiBackgroundWorkBridgeSource(),
    'provider supervisor': POSIX_PROVIDER_SUPERVISOR_SCRIPT,
    'relay authorization': RELAY_AUTHORIZATION
  }
  const unreadable = Object.entries(generated)
    .map(([name, text]) => [name, unreadableNewNames(text)] as const)
    .filter(([, names]) => names.length > 0)
  expect(unreadable).toEqual([])
})

describe('commands a darwin terminal runs after withAgentLoftEnv', () => {
  let dir: string
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'loft-env-run-'))
  })
  afterAll(() => {
    rmSync(dir, { recursive: true, force: true })
  })
  const run = (command: string, env: Record<string, string>) =>
    spawnSync('/bin/bash', ['-c', command], {
      env: withAgentLoftEnv({ PATH: '/usr/bin:/bin', HOME: dir, ...env }, 'darwin'),
      cwd: dir,
      encoding: 'utf8',
      timeout: 20_000
    })

  it('wait-for-setup runs setup, then the agent', () => {
    const runnerScriptPath = join(dir, 'setup.sh')
    writeFileSync(runnerScriptPath, 'echo setup-ran\n')
    const sequenced = createSequencedSetupAgentCommands({
      runnerScriptPath,
      startupCommand: 'echo agent-started',
      platform: 'posix',
      waitTimeoutSeconds: 10
    })
    const setup = run(sequenced.setupCommand, sequenced.setupEnv!)
    expect(setup.stdout).toContain('setup-ran')
    expect(setup.status).toBe(0)
    const startup = run(sequenced.startupCommand, sequenced.startupEnv!)
    expect(startup.stdout).toContain('agent-started')
    expect(startup.status).toBe(0)
  })

  it('a Codex started by path still gets inline images', () => {
    const codex = join(dir, 'codex')
    writeFileSync(codex, '#!/bin/sh\necho "kitty=${KITTY_WINDOW_ID:-}"\n', { mode: 0o755 })
    const result = run(withCodexStartupImageCommand(codex, 'posix'), {
      ORCA_IMAGE_PROTOCOL: 'kitty'
    })
    expect(result.stdout).toMatch(/^kitty=\S+/)
  })

  it('the relay MCP header names the token variable the published env carries', () => {
    const env = withAgentLoftEnv({ [MCP_TOKEN_ENV]: 'token' })
    expect(env[RELAY_TOKEN_ENV]).toBe('token')
    expect(RELAY_AUTHORIZATION).toBe(`Bearer \${${RELAY_TOKEN_ENV}}`)
  })
})
