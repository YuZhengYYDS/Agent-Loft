import { spawnSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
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

const repoRoot = join(__dirname, '../../../..')

// Set and read inside the extension's own process, or (the Hermes token) read from the session file the app writes.
const SELF_OWNED = new Set([
  'ORCA_PI_TITLE_MARKER_OWNED',
  'ORCA_PI_STATUS_OWNED',
  'ORCA_AGENT_SESSION_TOOL_TOKEN'
])

// Shell, fish, JS and Python ways of reading an environment variable.
const ENV_READ =
  /(?:\$\{?[+#]?|set -q |process\.env(?:\.|\[['"])|env(?:\.get\(|\[)['"]|environ(?:\.get\(|\[)['"]|getenv\(['"])(ORCA_[A-Z0-9_]*[A-Z0-9])/g

function renamedOrcaNames(names: Iterable<string>): string[] {
  return [...new Set(names)].filter(
    (name) => agentLoftEnvName(name) !== name && !SELF_OWNED.has(name)
  )
}

function unreadableNewNames(text: string): string[] {
  return renamedOrcaNames([...text.matchAll(ENV_READ)].map((m) => m[1])).filter(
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
    'claude agent view': CLAUDE_AGENT_VIEW_MOD_SOURCE
  }
  const unreadable = Object.entries(generated)
    .map(([name, text]) => [name, unreadableNewNames(text)] as const)
    .filter(([, names]) => names.length > 0)
  expect(unreadable).toEqual([])
})

// Hook scripts get withAgentLoftEnvPreamble from writeManagedScript*; the rest run outside terminals.
const REVIEWED_LEGACY_READERS: Record<string, string> = {
  'src/main/agent-hooks/installation/scripts/hook-post-command.ts': 'hook script preamble',
  'src/main/agent-hooks/installation/scripts/hook-process-capture.ts': 'hook script preamble',
  'src/main/agent-hooks/installation/scripts/hook-stdin-contract.ts': 'hook script preamble',
  'src/main/agent-hooks/installation/scripts/posix-hook-curl-config.ts': 'hook script preamble',
  'src/main/antigravity/hook-script.ts': 'hook script preamble',
  'src/main/antigravity/tui-state-script.ts': 'hook script preamble',
  'src/main/claude/hooks/claude-hook-decision-script.ts': 'hook script preamble',
  'src/main/claude/hooks/hook-script.ts': 'hook script preamble',
  'src/main/claude/hooks/statusline-script.ts': 'hook script preamble',
  'src/main/codex/hooks/definitions/codex-hook-script.ts': 'hook script preamble',
  'src/main/command-code/command-code-managed-script.ts': 'hook script preamble',
  'src/main/copilot/copilot-managed-script.ts': 'hook script preamble',
  'src/main/cursor/hook-script.ts': 'hook script preamble',
  'src/main/devin/hook-service.ts': 'hook script preamble',
  'src/main/droid/hook-service.ts': 'hook script preamble',
  'src/main/dsh/hook-service.ts': 'hook script preamble',
  'src/main/gemini/hook-service.ts': 'hook script preamble',
  'src/main/grok/grok-hook-script.ts': 'hook script preamble',
  'src/main/jcode/hook-service.ts': 'hook script preamble',
  'src/main/kimi/hook-service.ts': 'hook script preamble',
  'src/main/kiro/hook-service.ts': 'hook script preamble',
  'src/main/muse/hook-service.ts': 'hook script preamble',
  'src/main/zcode/hook-service.ts': 'hook script preamble',
  'src/main/cli/wsl/wsl-cli-scripts.ts':
    'WSL launcher, reached only from Windows, which keeps both names',
  'src/main/codex/history/shared-store/codex-thread-lock-probe-scripts.ts':
    'spawned by the app with its own env',
  'src/cli/plugins/authoring/plugin-panel-check-script.ts': 'spawned by the CLI with its own env',
  'src/main/pi/managed-extensions/titlebar-extension-source.ts': 'marker the extension sets itself'
}

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) {
      if (!['node_modules', '__tests__', 'testing'].includes(name)) {
        sourceFiles(path, out)
      }
    } else if (/\.tsx?$/.test(name) && !/\.(test|spec|eval)\.|fixture|test-harness/.test(name)) {
      out.push(path)
    }
  }
  return out
}

it('every source that emits a script reading a renamed ORCA_ name reads the new name or is reviewed', () => {
  // Shell reads (${ORCA_X, $ORCA_X) only occur inside emitted text; JS reads only in *-source/*-script files.
  const shellRead = /(?:\\\$\{|(?<![\\$])\$)(ORCA_[A-Z0-9_]*[A-Z0-9])/g
  const jsRead = /process\.env(?:\.|\[\\?['"])(ORCA_[A-Z0-9_]*[A-Z0-9])/g
  const unreviewed: string[] = []
  for (const file of sourceFiles(join(repoRoot, 'src'))) {
    const rel = relative(repoRoot, file)
    const text = readFileSync(file, 'utf8')
    const reads = [...text.matchAll(shellRead)].map((m) => m[1])
    if (/-(source|script)\.ts$/.test(file)) {
      reads.push(...[...text.matchAll(jsRead)].map((m) => m[1]))
    }
    const missing = renamedOrcaNames(reads).filter((name) => !text.includes(agentLoftEnvName(name)))
    if (missing.length > 0 && !REVIEWED_LEGACY_READERS[rel]) {
      unreviewed.push(`${rel}: ${missing.join(' ')}`)
    }
  }
  expect(unreviewed).toEqual([])
})
