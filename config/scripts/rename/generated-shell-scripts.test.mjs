// Invariant test: in every generated shell script (POSIX, Fish, and Windows .cmd), every variable
// read (including `${var:-default}` and nested single-quoted `sh -c '...'` scripts), shell function
// call, and batch label jump is bound in the script. Catches split LHS/RHS renames.
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { analyzeFile, applyMatches } from './rename-match.mjs'
import { FROZEN_FILE } from './rename-rules.mjs'
import { treeContext } from './orca-to-loft.mjs'
import {
  auditFishScript,
  auditPosixScript,
  auditWindowsCmdScript,
  findBrandVarBindingErrors,
  findUnboundShellFunctions,
  findUnboundShellReads,
  oppositeBrandTwin
} from './shell-script-bindings.mjs'

import { getManagedScript as getAntigravityHookScript } from '../../../src/main/antigravity/hook-script'
import { getAntigravityTuiStateScript } from '../../../src/main/antigravity/tui-state-script'
import { getManagedScript as getClaudeHookScript } from '../../../src/main/claude/hooks/hook-script'
import { getManagedStatusLineScript } from '../../../src/main/claude/hooks/statusline-script'
import { getManagedScript as getCodexHookScript } from '../../../src/main/codex/hooks/definitions/codex-hook-script'
import { buildCommandCodeManagedScript } from '../../../src/main/command-code/command-code-managed-script'
import { getManagedScript as getCopilotHookScript } from '../../../src/main/copilot/copilot-managed-script'
import { getManagedScript as getCursorHookScript } from '../../../src/main/cursor/hook-script'
import { getManagedScript as getGeminiHookScript } from '../../../src/main/gemini/hook-service'
import { getGrokManagedScript } from '../../../src/main/grok/grok-hook-script'
import { buildWindowsGrokHookScript } from '../../../src/main/grok/windows-grok-hook-script'
import {
  buildPosixAgentHookPostCommand,
  buildPosixHookMetadataCacheLines
} from '../../../src/main/agent-hooks/installation/scripts/hook-post-command'
import { buildWslMarkerLastScript } from '../../../src/main/workspaces/removal/wsl-worktree-marker-script'
import { getDaemonBashShellReadyRcfileContent } from '../../../src/main/daemon/shell-readiness/daemon-bash-shell-ready-rcfile'
import { getBashShellReadyRcfileContent } from '../../../src/main/providers/local-pty/local-pty-shell-ready-bash-rcfile'
import { buildZshStartupHook } from '../../../src/main/pty/shell-startup/zsh-startup-wrapper-builder'
import { getFishVendorConfSnippet } from '../../../src/main/pty/shell-startup/fish-xdg-data-dirs-handoff'
import { getFishShellReadyInitCommand } from '../../../src/main/pty/shell-startup/shell-templates'
import { renderLegacyTerminalWindowsCmdTombstone } from '../../../src/main/pty/shell-startup/legacy-terminal-windows-tombstone'
import { loftdMachineClaimCommand } from '../../../src/main/managed-server/host-state/loftd-machine-claim-command'
import { remoteLoftdBuildHashCommand } from '../../../src/main/managed-server/install/loftd-remote-build-hash'
import {
  createExecProbedStageCommand,
  probeRemoteNodeRuntimeCommand,
  promoteRemoteNodeRuntimeCommand,
  recheckAndPromoteRemoteNodeRuntimeCommand,
  remoteNodeRuntimePresentCommand
} from '../../../src/main/managed-server/install/loftd-remote-node-runtime-commands'
import {
  recordedNodeRuntimeProbeCommand,
  recordedRemoteNodeRuntimeProbeCommand
} from '../../../src/main/managed-server/install/loftd-remote-node-runtime-recorded-probe'
import { hostDownloadNodeRuntimeCommand } from '../../../src/main/managed-server/install/remote-node-runtime-host-download'
import { posixReleaseOwnedLockCommand } from '../../../src/main/managed-server/install/remote-node-runtime-store-lock'
import {
  loftdBashStdioBridgeCommand,
  loftdPosixStdioBridgeCommand
} from '../../../src/main/managed-server/lifecycle/loftd-stdio-bridge-script'
import {
  captureLoftdStateSnapshotCommand,
  clearLoftdStateSnapshotMembersCommand,
  compareLoftdStateSnapshotCommand,
  probeLoftdStateSnapshotCommand,
  restoreLoftdStateSnapshotCommand
} from '../../../src/main/managed-server/host-state/loftd-state-snapshot'
import { buildWslPaneCdCommand } from '../../../src/main/providers/shell-launch/windows/wsl-pane-cd-command'
import { REMOTE_NODE_PATH_PROBE_SCRIPT } from '../../../src/main/ssh/remote-host/node-toolchain/ssh-remote-node-probe-script'
import { wslLoftdConnectStateCommand } from '../../../src/main/wsl/loftd/wsl-loftd-connect-state-snapshot'
import { wslAccountFactsCommand } from '../../../src/main/wsl/loftd/wsl-loftd-account-facts'
import { wslAccountKeysCommand } from '../../../src/main/wsl/host-lifecycle/wsl-host-account-migration'
import { wslGuestShellPaths } from '../../../src/main/wsl/filesystem/wsl-guest-drive-path'
import { SH_WSL_ENV_FILE } from '../../../src/main/wsl/filesystem/wsl-shell-cwd-report'
import { buildWindowsRunnerScript } from '../../../src/main/workspace-hooks/setup-runner-script-text'
import { getHiddenProbeWslCwdSetupCommands } from '../../../src/main/lib/hidden-probe-cwd'
import { ensureClaudeAgentTeamsShimDir } from '../../../src/main/runtime/terminal/launch/claude-agent-teams-shim-env'
import { buildUnixCliLauncher } from '../../../src/main/cli/launchers/cli-dev-launcher'
import {
  buildBareLoftCliScript,
  buildBareLoftDispatcherScript
} from '../../../src/main/cli/launchers/linux-bare-loft-dispatcher'
import {
  buildColocatedWslLauncher,
  buildWslLauncher,
  wslInteropRecoveryScript
} from '../../../src/main/cli/wsl/wsl-cli-scripts'
import {
  buildWslCapturedLoginShellCommand,
  buildWslInteractiveLoginShellCommand,
  buildWslLoginShellCommand,
  getWslFishInitCommand
} from '../../../src/shared/shell/wsl/wsl-login-shell-command'
import { wslGuestRootMarkerCommand } from '../../../src/shared/shell/wsl/wsl-guest-root-marker'
import { buildPosixCommandPathLookupScript } from '../../../src/shared/shell/command-resolution/posix-command-path-lookup'
import { buildPosixFallbackPathPrelude } from '../../../src/shared/shell/command-resolution/posix-version-manager-bin-dirs'
import { buildPosixStdoutFence } from '../../../src/shared/shell/launch/posix-stdout-fence'
import { MCP_ENV_WRAPPER_SCRIPT } from '../../../src/shared/mcp-servers/mcp-env-pairs'
import { planHermesStartupQuery } from '../../../src/shared/agent-launch/startup/hermes-startup-query'

export { findUnboundShellReads }

const REPO = path.resolve(import.meta.dirname, '../../..')
const POSIX_HOST = { platform: 'linux', arch: 'x64', shell: 'posix', isWindows: false }
const NODE_TARGET = 'linux-x64-glibc'

const OPTIONAL_HOOK_POST_VARS = new Set([
  'orca_agent_process',
  'orca_tmux_pane',
  'loft_agent_process',
  'loft_tmux_pane',
  'orca_hook_meta_curl',
  'loft_hook_meta_curl'
])

const INTERACTIVE_RCFILE_OPTIONAL_VARS = new Set([
  '__orca_chained_debug_trap',
  '__orca_in_command',
  '__orca_in_debug_capture',
  '__orca_in_legacy_prompt_wrapper',
  '__orca_in_prompt_command',
  '__orca_in_prompt_dispatch',
  '__orca_in_startup_command',
  '__orca_initial_prompt',
  '__orca_initializing_wrapper',
  '__orca_outer_debug_trap_spec',
  '__orca_prev_line_init_fn',
  '__orca_prompt_status',
  '__orca_prompt_status_capture_command',
  '__orca_restore_ready_ps1',
  '__orca_user_debug_trap'
])

function buildAllGeneratedPosixScripts() {
  const wslDrive = wslGuestShellPaths(['C:\\Users\\dev\\repo'], 1)
  const hermesPlan = planHermesStartupQuery({
    baseCommand: 'hermes',
    prompt: 'hello',
    platform: 'darwin',
    shell: 'posix'
  })
  const promoteArgs = {
    stageDir: '/tmp/stage',
    archive: 'node.tar.gz',
    runtimeDir: '/home/user/.agent-loft/node',
    target: NODE_TARGET,
    token: 'tok1'
  }
  const snapRoot = '/home/user/.config/agent-loft'
  const snapBase = '/home/user/.agent-loft'
  const entries = [
    ['antigravity/hook-script', getAntigravityHookScript('posix'), 'sh'],
    ['antigravity/tui-state-script', getAntigravityTuiStateScript('posix'), 'sh'],
    [
      'claude/hook-script (default)',
      getClaudeHookScript('posix'),
      'sh',
      new Set(['orca_hook_tool_event', 'loft_hook_tool_event'])
    ],
    [
      'claude/hook-script (decides+spool)',
      getClaudeHookScript('posix', {
        decidesPreToolUse: true,
        spoolToolEvents: true,
        skipWhenDevinImportsClaude: true,
        skipWhenGrokImportsClaude: true,
        skipWhenCursorImportsClaude: true
      }),
      'sh'
    ],
    ['claude/statusline-script', getManagedStatusLineScript('posix'), 'sh'],
    ['codex/hook-script', getCodexHookScript('posix'), 'sh', OPTIONAL_HOOK_POST_VARS],
    [
      'command-code/managed-script',
      buildCommandCodeManagedScript('posix'),
      'sh',
      OPTIONAL_HOOK_POST_VARS
    ],
    ['copilot/managed-script', getCopilotHookScript('posix'), 'sh', OPTIONAL_HOOK_POST_VARS],
    ['cursor/hook-script', getCursorHookScript('posix'), 'sh', OPTIONAL_HOOK_POST_VARS],
    ['gemini/hook-script', getGeminiHookScript('posix'), 'sh', OPTIONAL_HOOK_POST_VARS],
    ['grok/hook-script', getGrokManagedScript('posix'), 'sh', OPTIONAL_HOOK_POST_VARS],
    [
      'hook-post-command (cachedMetadata+windowsCurlFallback)',
      [
        '#!/bin/sh',
        'payload="{}"',
        ...buildPosixHookMetadataCacheLines(),
        ...buildPosixAgentHookPostCommand('claude', {
          cachedMetadata: true,
          windowsCurlFallback: true
        })
      ].join('\n'),
      'sh',
      OPTIONAL_HOOK_POST_VARS
    ],
    [
      'wsl-worktree-marker-script',
      buildWslMarkerLastScript('/home/user/repo/.git', {
        expectedMarker: 'gitdir: /home/user/.git/worktrees/w1',
        folder: '/home/user/repo'
      }),
      'sh'
    ],
    [
      'daemon-bash-shell-ready-rcfile',
      getDaemonBashShellReadyRcfileContent(),
      'bash',
      INTERACTIVE_RCFILE_OPTIONAL_VARS
    ],
    [
      'local-pty-shell-ready-bash-rcfile',
      getBashShellReadyRcfileContent(),
      'bash',
      INTERACTIVE_RCFILE_OPTIONAL_VARS
    ],
    [
      'zsh-startup-wrapper-builder',
      buildZshStartupHook({
        headerLabel: 'Agent Loft zsh test wrapper',
        readyMarkerEscaped: '\\033]777;orca-shell-ready\\007',
        osc133CommandMarkers: true,
        startupCommandDelivery: true,
        overlayRestoreComment: '# overlay',
        restores: {
          managedWslCli: true,
          agentTeamsPath: true,
          remoteCliBinDir: true,
          codexHome: true
        }
      }),
      null,
      INTERACTIVE_RCFILE_OPTIONAL_VARS
    ],
    ['loftd-machine-claim-command', loftdMachineClaimCommand(POSIX_HOST, '/home/user', 'm1'), 'sh'],
    ['loftd-remote-build-hash', remoteLoftdBuildHashCommand(POSIX_HOST, snapBase), 'sh'],
    [
      'loftd-remote-node-runtime:stage',
      createExecProbedStageCommand(POSIX_HOST, '/tmp/runtime-stage'),
      'sh'
    ],
    [
      'loftd-remote-node-runtime:probe',
      probeRemoteNodeRuntimeCommand(POSIX_HOST, `${snapBase}/node`, NODE_TARGET),
      'sh'
    ],
    [
      'loftd-remote-node-runtime:present',
      remoteNodeRuntimePresentCommand(POSIX_HOST, `${snapBase}/node`, true),
      'sh'
    ],
    [
      'loftd-remote-node-runtime:promote',
      promoteRemoteNodeRuntimeCommand(POSIX_HOST, promoteArgs),
      'sh'
    ],
    [
      'loftd-remote-node-runtime:recheck-promote',
      recheckAndPromoteRemoteNodeRuntimeCommand(POSIX_HOST, promoteArgs),
      'sh'
    ],
    [
      'loftd-remote-node-runtime-recorded-probe:local',
      recordedNodeRuntimeProbeCommand(POSIX_HOST, `${snapBase}/node`, '0'.repeat(64)),
      'sh'
    ],
    [
      'loftd-remote-node-runtime-recorded-probe:remote',
      recordedRemoteNodeRuntimeProbeCommand(POSIX_HOST, `${snapBase}/node`, NODE_TARGET),
      'sh'
    ],
    [
      'remote-node-runtime-host-download',
      hostDownloadNodeRuntimeCommand(POSIX_HOST, { stageDir: '/tmp/stage', target: NODE_TARGET }),
      'sh'
    ],
    [
      'remote-node-runtime-store-lock',
      posixReleaseOwnedLockCommand(POSIX_HOST, '/tmp/store.lock', {
        fileName: 'owner.json',
        token: 'owner-1'
      }),
      'sh'
    ],
    ['loftd-stdio-bridge:posix', loftdPosixStdioBridgeCommand(6768), 'sh'],
    ['loftd-stdio-bridge:bash', loftdBashStdioBridgeCommand(6768), 'sh'],
    [
      'loftd-state-snapshot:capture',
      captureLoftdStateSnapshotCommand(POSIX_HOST, snapRoot, '/tmp/snap', snapBase),
      'sh'
    ],
    [
      'loftd-state-snapshot:probe',
      probeLoftdStateSnapshotCommand(POSIX_HOST, '/tmp/snap', snapBase),
      'sh'
    ],
    [
      'loftd-state-snapshot:restore',
      restoreLoftdStateSnapshotCommand(POSIX_HOST, snapRoot, '/tmp/snap', snapBase),
      'sh'
    ],
    [
      'loftd-state-snapshot:clear',
      clearLoftdStateSnapshotMembersCommand(POSIX_HOST, snapRoot, snapBase),
      'sh'
    ],
    [
      'loftd-state-snapshot:compare',
      compareLoftdStateSnapshotCommand(POSIX_HOST, snapRoot, '/tmp/snap', snapBase),
      'sh'
    ],
    ['wsl-pane-cd-command', buildWslPaneCdCommand('C:\\Users\\dev\\repo'), 'sh'],
    ['ssh-remote-node-probe-script', REMOTE_NODE_PATH_PROBE_SCRIPT, 'sh'],
    [
      'wsl-loftd-connect-state-snapshot',
      wslLoftdConnectStateCommand(POSIX_HOST, {
        activation: `${snapBase}/activation.json`,
        transaction: `${snapBase}/transaction.json`,
        instanceLock: `${snapRoot}/orcad.lock`,
        fence: `${snapBase}/fence.lock`
      }),
      'sh'
    ],
    ['wsl-loftd-account-facts', wslAccountFactsCommand(), 'sh'],
    ['wsl-host-account-migration', wslAccountKeysCommand(), 'sh'],
    ['wsl-guest-drive-path', `${wslDrive.prelude}printf '%s\\n' ${wslDrive.words.join(' ')}`, 'sh'],
    ['wsl-guest-root-marker', wslGuestRootMarkerCommand(), 'sh'],
    [
      'posix-command-path-lookup (default)',
      buildPosixCommandPathLookupScript({ kind: 'literal', value: 'git' }),
      'sh'
    ],
    [
      'posix-command-path-lookup (skipWindowsMountDirs)',
      buildPosixCommandPathLookupScript(
        { kind: 'literal', value: 'git' },
        { skipWindowsMountDirs: true }
      ),
      'sh'
    ],
    ['posix-version-manager-bin-dirs', buildPosixFallbackPathPrelude(), 'sh'],
    ['posix-stdout-fence', buildPosixStdoutFence('echo ok', 'WSL', 'nonce1').command, 'sh'],
    ['mcp-env-pairs', MCP_ENV_WRAPPER_SCRIPT, 'bash'],
    ['hermes-startup-query', hermesPlan?.command ?? '', 'sh'],
    ['hidden-probe-cwd', getHiddenProbeWslCwdSetupCommands().join('\n'), 'sh'],
    ['wsl-shell-cwd-report', SH_WSL_ENV_FILE, 'sh'],
    [
      'cli-dev-launcher',
      buildUnixCliLauncher('/app/electron', '/app/out/cli/index.js', '/tmp/ud', '/tmp/bin/loft'),
      'sh'
    ],
    ['linux-bare-loft-dispatcher:cli', buildBareLoftCliScript('/usr/local/bin/agent-loft'), 'sh'],
    [
      'linux-bare-loft-dispatcher:dispatcher',
      buildBareLoftDispatcherScript('/usr/local/bin/agent-loft'),
      'sh'
    ],
    ['wsl-cli-scripts:interop', wslInteropRecoveryScript(), 'sh'],
    ['wsl-cli-scripts:launcher', buildWslLauncher('C:\\Program Files\\Agent Loft\\loft.cmd'), 'sh'],
    [
      'wsl-cli-scripts:colocated',
      buildColocatedWslLauncher(
        'C:\\Program Files\\Agent Loft\\loft.cmd',
        'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe'
      ),
      'sh'
    ],
    ['wsl-login-shell-command', buildWslLoginShellCommand('echo ok'), 'sh'],
    [
      'wsl-login-shell-command:captured',
      buildWslCapturedLoginShellCommand('echo ok', 'nonce1').command,
      'sh'
    ],
    ['wsl-login-shell-command:interactive', buildWslInteractiveLoginShellCommand(), 'sh']
  ]
  return entries.map(([name, script, syntax, optional]) => ({ name, script, syntax, optional }))
}

describe('generated shell script variable, function, nested-script, and batch bindings', () => {
  it('catches split LHS/RHS bugs across unguarded reads, ${var:-default}, functions, nested sh -c, and .cmd scripts', () => {
    const brokenUnguarded = [
      '#!/bin/sh',
      'orca_hook_cache_id=$AGENT_LOFT_PANE_KEY',
      'orca_line=abc',
      'printf "%s %s %s\\n" "$loft_hook_cache_id" "${loft_line%c}" "${#loft_line}"'
    ].join('\n')
    expect(findUnboundShellReads(brokenUnguarded)).toEqual(['loft_hook_cache_id', 'loft_line'])

    const brokenDefaulted = [
      '#!/bin/sh',
      'orca_agent_process=pid1',
      'printf "%s\\n" "${loft_agent_process:-}"'
    ].join('\n')
    expect(findBrandVarBindingErrors(brokenDefaulted)).toEqual([
      'loft_agent_process (split-brand read; script assigns orca_agent_process)'
    ])

    const brokenFn = ['#!/bin/sh', 'orca_dl_get() { echo ok; }', 'loft_dl_get'].join('\n')
    expect(findUnboundShellFunctions(brokenFn)).toEqual([
      'loft_dl_get',
      'loft_dl_get (opposite-brand twin of defined function orca_dl_get)'
    ])

    const brokenNested = `sh -c 'orca_t=$1; echo "$loft_t"' sh arg`
    expect(auditPosixScript(brokenNested)).toEqual([
      'nested[0]: unbound reads [loft_t]',
      'nested[0]: brand var errors [loft_t (split-brand read; script assigns orca_t)]'
    ])

    const brokenCmd = [
      '@echo off',
      'set "orca_code_page=65001"',
      'echo %loft_code_page%',
      'call :loft_setup_script',
      ':orca_setup_script'
    ].join('\r\n')
    expect(auditWindowsCmdScript(brokenCmd)).toEqual([
      'unbound cmd label :loft_setup_script',
      'unbound cmd var loft_code_page'
    ])

    const healthy = [
      '#!/bin/sh',
      'loft_hook_cache_id=$AGENT_LOFT_PANE_KEY',
      'loft_dl_get() { printf "%s\\n" "$loft_hook_cache_id" "$1" "${HOME}"; }',
      'loft_dl_get ok'
    ].join('\n')
    expect(auditPosixScript(healthy)).toEqual([])
  })

  it('has zero orphan variables, split defaults, unbound functions, or nested sh -c bugs across all generated POSIX scripts', async () => {
    const scripts = buildAllGeneratedPosixScripts()
    const tmpRoot = mkdtempSync(path.join(tmpdir(), 'loft-shim-check-'))
    try {
      await ensureClaudeAgentTeamsShimDir(tmpRoot)
      scripts.push({
        name: 'claude-agent-teams-shim:tmux',
        script: readFileSync(path.join(tmpRoot, 'tmux'), 'utf8'),
        syntax: 'sh'
      })
    } finally {
      rmSync(tmpRoot, { recursive: true, force: true })
    }

    const failures = []
    for (const entry of scripts) {
      const errs = auditPosixScript(entry.script, entry.optional ?? new Set())
      if (errs.length > 0) {
        failures.push(`${entry.name}: ${errs.join('; ')}`)
      }
      if (process.platform !== 'win32' && entry.syntax) {
        const bin = entry.syntax === 'bash' ? '/bin/bash' : '/bin/sh'
        const res = spawnSync(bin, ['-n'], { input: entry.script, encoding: 'utf8' })
        if (res.status !== 0) {
          failures.push(`${entry.name}: ${bin} -n failed: ${(res.stderr || '').trim()}`)
        }
      }
    }
    expect(failures).toEqual([])
  })

  it('has zero orphan variables or unbound functions in generated Fish scripts', () => {
    const fishScripts = [
      ['fish-xdg-data-dirs-handoff', getFishVendorConfSnippet()],
      [
        'shell-templates:fish-ready',
        getFishShellReadyInitCommand('\\033]777;orca-shell-ready\\007', true, true)
      ],
      ['wsl-login-shell-command:fish-init', getWslFishInitCommand()]
    ]
    const failures = []
    for (const [name, script] of fishScripts) {
      const errs = auditFishScript(script)
      if (errs.length > 0) {
        failures.push(`${name}: ${errs.join('; ')}`)
      }
    }
    expect(failures).toEqual([])
  })

  it('has zero unbound variables or labels in generated Windows .cmd scripts', () => {
    const cmdScripts = [
      ['setup-runner:ascii', buildWindowsRunnerScript('echo hi')],
      ['setup-runner:non-ascii', buildWindowsRunnerScript('cd "C:\\Users\\J\u00f6rg"')],
      ['windows-grok-hook-script', buildWindowsGrokHookScript()],
      ['legacy-terminal-windows-tombstone:git', renderLegacyTerminalWindowsCmdTombstone('git')],
      ['legacy-terminal-windows-tombstone:gh', renderLegacyTerminalWindowsCmdTombstone('gh')]
    ]
    const failures = []
    for (const [name, script] of cmdScripts) {
      const errs = auditWindowsCmdScript(script)
      if (errs.length > 0) {
        failures.push(`${name}: ${errs.join('; ')}`)
      }
    }
    expect(failures).toEqual([])
  })

  it('has zero split-brand variable or function references in module-private inline shell scripts', () => {
    const privateInlineScriptFiles = [
      'src/main/jcode/hook-service.ts',
      'src/main/devin/hook-service.ts',
      'src/main/droid/hook-service.ts',
      'src/main/dsh/hook-service.ts',
      'src/main/kimi/hook-service.ts',
      'src/main/kiro/hook-service.ts',
      'src/main/muse/hook-service.ts',
      'src/main/zcode/hook-service.ts',
      'src/main/workspaces/removal/local-worktree-filesystem.ts',
      'src/main/wsl/execution/wsl-guest-environment.ts',
      'src/main/git/command-runner/host-routing/wsl-git-read-environment.ts',
      'src/main/git/command-runner/process-capture/wsl-process-group-termination.ts'
    ]
    const failures = []
    for (const rel of privateInlineScriptFiles) {
      const text = readFileSync(path.join(REPO, rel), 'utf8')
      const tokens = new Set()
      for (const m of text.matchAll(
        /(?<![A-Za-z0-9_])(_*(?:orca|loft)d?_[a-z][a-z0-9_]*)(?![A-Za-z0-9_])/g
      )) {
        tokens.add(m[1])
      }
      for (const tok of tokens) {
        const twin = oppositeBrandTwin(tok)
        if (twin && tokens.has(twin)) {
          failures.push(`${rel}: mixed-brand pair ${tok} / ${twin}`)
        }
      }
    }
    expect(failures).toEqual([])
  })

  it('has zero unbound variable reads in shipped POSIX shell launchers', () => {
    const files = [
      'resources/darwin/bin/loft',
      'resources/linux/bin/orca-ide',
      'resources/linux/packaging/after-install.sh',
      'resources/linux/packaging/after-remove.sh'
    ]
    const failures = []
    for (const rel of files) {
      const script = readFileSync(path.join(REPO, rel), 'utf8')
      const unbound = findUnboundShellReads(script)
      if (unbound.length > 0) {
        failures.push(`${rel}: unbound reads [${unbound.join(', ')}]`)
      }
    }
    expect(failures).toEqual([])
  })

  it('preserves held boundary lowercase orca_* shell variables across C4 transform', () => {
    const heldBoundaryFiles = [
      'src/main/daemon/shell-readiness/daemon-bash-shell-ready-rcfile.ts',
      'src/main/providers/local-pty/local-pty-shell-ready-bash-rcfile.ts',
      'src/main/pty/shell-startup/bash-prompt-command-composition.ts',
      'src/main/pty/shell-startup/shell-templates.ts',
      'src/main/pty/shell-startup/zsh-startup-wrapper-builder.ts',
      'src/main/pty/shell-startup/zsh-deferred-startup-line-init.ts',
      'src/main/pty/shell-startup/zsh-wsl-shell-exit-marker.ts',
      'src/main/pty/shell-startup/shell-cwd-report.ts',
      'src/main/pty/shell-startup/posix-shell-startup-command.ts',
      'src/main/pty/shell-startup/fish-xdg-data-dirs-handoff.ts',
      'src/main/pty/shell-startup/omp-shell-wrapper.ts',
      'src/main/pty/shell-startup/legacy-terminal-windows-tombstone.ts',
      'src/shared/shell/fish-cwd-report.ts',
      'src/shared/shell/launch/agents/claude-shell-function.ts',
      'src/shared/shell/launch/agents/codex-shell-function.ts',
      'src/shared/shell/launch/orca-cli-shell-path.ts',
      'src/main/wsl/filesystem/wsl-shell-cwd-report.ts',
      'src/main/wsl/execution/wsl-managed-cli-path-restore.ts',
      'src/shared/shell/wsl/wsl-shell-exit-marker.ts',
      'src/shared/agent-launch/startup/omp-draft-launch.ts'
    ]
    const texts = new Map([
      [FROZEN_FILE, readFileSync(path.join(REPO, FROZEN_FILE), 'utf8')],
      ...heldBoundaryFiles.map((f) => [f, readFileSync(path.join(REPO, f), 'utf8')])
    ])
    const ctx = treeContext([...texts.keys()], texts)
    const introducedLoftVars = []
    for (const file of heldBoundaryFiles) {
      const before = texts.get(file)
      const matches = analyzeFile(file, before, { ...ctx, fileWords: new Set() })
      const after = applyMatches(before, matches, 'c4')
      for (const m of after.matchAll(/\$(?:\{[#!]?)?(_*loftd?_[a-z][a-z0-9_]*)/g)) {
        if (!before.includes(m[0])) {
          introducedLoftVars.push(`${file}: ${m[0]}`)
        }
      }
    }
    expect(introducedLoftVars).toEqual([])
  })
})
