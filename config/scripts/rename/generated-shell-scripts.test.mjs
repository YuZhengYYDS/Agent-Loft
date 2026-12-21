// Invariant test: in every generated POSIX shell script, every variable that is read is either
// assigned/bound in the script, a documented env/builtin shell variable, or a positional parameter.
// Catches split LHS/RHS renames (e.g. `orca_foo=` left unchanged while `$orca_foo` becomes `$loft_foo`).
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { analyzeFile, applyMatches } from './rename-match.mjs'
import { FROZEN_FILE } from './rename-rules.mjs'
import { treeContext } from './orca-to-loft.mjs'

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
import { buildWslMarkerLastScript } from '../../../src/main/workspaces/removal/wsl-worktree-marker-script'
import { getDaemonBashShellReadyRcfileContent } from '../../../src/main/daemon/shell-readiness/daemon-bash-shell-ready-rcfile'
import { getBashShellReadyRcfileContent } from '../../../src/main/providers/local-pty/local-pty-shell-ready-bash-rcfile'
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
import { SH_WSL_ENV_FILE } from '../../../src/main/wsl/filesystem/wsl-shell-cwd-report'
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
  buildWslLoginShellCommand
} from '../../../src/shared/shell/wsl/wsl-login-shell-command'

const REPO = path.resolve(import.meta.dirname, '../../..')

// Standard POSIX / Bash / Zsh shell built-in variables (non-UPPERCASE ones; ALL-CAPS env vars are classified separately).
const SHELL_BUILTINS = new Set([
  'status',
  'pipestatus',
  'precmd_functions',
  'preexec_functions',
  'chpwd_functions',
  'zsh_eval_context',
  'fpath',
  'path',
  'cdpath',
  'manpath',
  'mailpath',
  'signals',
  'reply',
  'match',
  'mbegin',
  'mend'
])

/**
 * Strips single-quoted spans and shell `#` comments while preserving line structure,
 * returning only shell code where `$var` expansions actually occur.
 */
function stripSingleQuotesAndComments(script) {
  let out = ''
  let i = 0
  const n = script.length
  let inDouble = false
  let inSingle = false
  while (i < n) {
    const c = script[i]
    if (inSingle) {
      if (c === "'") {
        inSingle = false
        out += "'"
      } else if (c === '\n') {
        out += '\n'
      } else {
        out += ' '
      }
      i++
      continue
    }
    if (inDouble) {
      if (c === '\\' && i + 1 < n) {
        // Keep escaped chars neutralized so `\$foo` is not mistaken for a live `$foo` read.
        out += '  '
        i += 2
        continue
      }
      if (c === '"') {
        inDouble = false
      }
      out += c
      i++
      continue
    }
    if (c === '\\' && i + 1 < n) {
      out += '  '
      i += 2
      continue
    }
    if (c === "'") {
      inSingle = true
      out += "'"
      i++
      continue
    }
    if (c === '"') {
      inDouble = true
      out += '"'
      i++
      continue
    }
    if (c === '#' && (i === 0 || /[\s;|&({]/.test(script[i - 1]))) {
      while (i < n && script[i] !== '\n') {
        i++
      }
      continue
    }
    out += c
    i++
  }
  return out
}

/** Collects every variable assigned or bound in a POSIX/bash/zsh script. */
function collectAssignedVars(code, rawScript) {
  const assigned = new Set()
  // Direct assignments: `foo=...`, `foo+=...`, `foo[0]=...`, `local foo=...`, `export foo=...`
  for (const m of code.matchAll(
    /(?<![A-Za-z0-9_])([A-Za-z_][A-Za-z0-9_]*)(?:\[[^\]]*\])?\+?=(?!=)/g
  )) {
    assigned.add(m[1])
  }
  // Deferred shell callback assignments inside single-quoted `PROMPT_COMMAND` / `trap` / `*_prompt_command` args
  for (const m of rawScript.matchAll(
    /(?:PROMPT_COMMAND|prompt_command|trap)[^\n]*'[^'\n]*(?<![A-Za-z0-9_])([A-Za-z_][A-Za-z0-9_]*)\+?=(?!=)/g
  )) {
    assigned.add(m[1])
  }
  // `for var in` / `for var;` / `for var\n` / `select var in`
  for (const m of code.matchAll(
    /\b(?:for|select)[ \t]+([A-Za-z_][A-Za-z0-9_]*)(?=[ \t]*(?:\bin\b|[;\n]))/g
  )) {
    assigned.add(m[1])
  }
  // `read [-flags] var1 var2 ...`
  for (const m of code.matchAll(
    /\bread(?:[ \t]+-[a-zA-Z]+(?:[ \t]+(?:[^ \t;|&)\n]+))?)*[ \t]+([A-Za-z_][A-Za-z0-9_]*(?:[ \t]+[A-Za-z_][A-Za-z0-9_]*)*)/g
  )) {
    for (const tok of m[1].split(/[ \t]+/)) {
      if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(tok)) {
        assigned.add(tok)
      }
    }
  }
  // `local`, `typeset`, `declare`, `readonly`, `export` bare declarations (`local a b`)
  for (const m of code.matchAll(
    /\b(?:local|typeset|declare|readonly|export)(?:[ \t]+-[a-zA-Z]+)*[ \t]+([A-Za-z_][A-Za-z0-9_]*(?:[ \t]+[A-Za-z_][A-Za-z0-9_]*)*)/g
  )) {
    for (const tok of m[1].split(/[ \t]+/)) {
      if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(tok)) {
        assigned.add(tok)
      }
    }
  }
  // `printf -v var`
  for (const m of code.matchAll(/\bprintf[ \t]+-v[ \t]+([A-Za-z_][A-Za-z0-9_]*)/g)) {
    assigned.add(m[1])
  }
  // `eval "var=..."` or `eval "$var=..."`
  for (const m of code.matchAll(/\beval[ \t]+["']?([A-Za-z_][A-Za-z0-9_]*)=/g)) {
    assigned.add(m[1])
  }
  // Arithmetic assignments: `$(( var = ... ))`, `(( var++ ))`, `(( var += ... ))`
  for (const m of code.matchAll(
    /\(\([^)]*\b([A-Za-z_][A-Za-z0-9_]*)[ \t]*(?:\+\+|--|[+\-*/%]?=(?!=))/g
  )) {
    assigned.add(m[1])
  }
  return assigned
}

/**
 * Collects every unguarded variable read (`$name`, `${name}`, `${#name}`, `${name%...}`, etc.),
 * excluding POSIX default-value expansions (`${name:-default}`, `${name-default}`) and
 * variables explicitly presence-guarded via `[[ -n "${name:-}" ]]` / `[ -n "${name:-}" ]`.
 */
function collectUnguardedReadVars(code) {
  const presenceGuarded = new Set()
  for (const m of code.matchAll(/\[\[?[ \t]+-n[ \t]+"?\$\{([A-Za-z_][A-Za-z0-9_]*):?-[^}]*\}"?/g)) {
    presenceGuarded.add(m[1])
  }
  const reads = new Set()
  for (const m of code.matchAll(
    /\$(?:(\{)([#!]?)([A-Za-z_][A-Za-z0-9_]*)([^}]*)\}|([A-Za-z_][A-Za-z0-9_]*))/g
  )) {
    if (m[1]) {
      const prefixOp = m[2]
      const name = m[3]
      const rest = m[4]
      // `${name:-default}` and `${name-default}` are POSIX default-guarded optional reads.
      if (!prefixOp && /^:?-/.test(rest)) {
        continue
      }
      if (!presenceGuarded.has(name)) {
        reads.add(name)
      }
    } else {
      const name = m[5]
      if (!presenceGuarded.has(name)) {
        reads.add(name)
      }
    }
  }
  return reads
}

/**
 * Returns every unguarded variable read in `script` that is NOT:
 *   - assigned/bound in `script`
 *   - a positional/special parameter (`$0`..`$9`, `$@`, `$*`, etc. — excluded by identifier regex)
 *   - a POSIX/Bash/Zsh built-in shell variable (`SHELL_BUILTINS`)
 *   - an uppercase environment variable (`^[A-Z][A-Z0-9_]*$`, e.g. `HOME`, `PATH`, `ORCA_*`, `AGENT_LOFT_*`)
 */
export function findUnboundShellReads(script) {
  const code = stripSingleQuotesAndComments(script)
  const assigned = collectAssignedVars(code, script)
  const reads = collectUnguardedReadVars(code)
  const unbound = []
  for (const name of reads) {
    if (assigned.has(name)) {
      continue
    }
    if (SHELL_BUILTINS.has(name)) {
      continue
    }
    // Standard environment variables are UPPER_SNAKE_CASE (e.g. HOME, PATH, TMPDIR, ORCA_*, AGENT_LOFT_*).
    if (/^[A-Z][A-Z0-9_]*$/.test(name)) {
      continue
    }
    unbound.push(name)
  }
  return unbound.sort()
}

const POSIX_HOST = {
  platform: 'linux',
  arch: 'x64',
  shell: 'posix',
  isWindows: false
}

const NODE_TARGET = 'linux-x64-glibc'

function buildAllGeneratedShellScripts() {
  return [
    ['antigravity/hook-script', getAntigravityHookScript('posix')],
    ['antigravity/tui-state-script', getAntigravityTuiStateScript('posix')],
    ['claude/hook-script (default)', getClaudeHookScript('posix')],
    [
      'claude/hook-script (decides+spool)',
      getClaudeHookScript('posix', {
        decidesPreToolUse: true,
        spoolToolEvents: true,
        skipWhenDevinImportsClaude: true,
        skipWhenGrokImportsClaude: true,
        skipWhenCursorImportsClaude: true
      })
    ],
    ['claude/statusline-script', getManagedStatusLineScript('posix')],
    ['codex/hook-script', getCodexHookScript('posix')],
    ['command-code/managed-script', buildCommandCodeManagedScript('posix')],
    ['copilot/managed-script', getCopilotHookScript('posix')],
    ['cursor/hook-script', getCursorHookScript('posix')],
    ['gemini/hook-script', getGeminiHookScript('posix')],
    ['grok/hook-script', getGrokManagedScript('posix')],
    [
      'wsl-worktree-marker-script',
      buildWslMarkerLastScript('/home/user/repo/.git', {
        expectedMarker: 'gitdir: /home/user/.git/worktrees/w1',
        folder: '/home/user/repo'
      })
    ],
    ['daemon-bash-shell-ready-rcfile', getDaemonBashShellReadyRcfileContent()],
    ['local-pty-shell-ready-bash-rcfile', getBashShellReadyRcfileContent()],
    ['loftd-remote-build-hash', remoteLoftdBuildHashCommand(POSIX_HOST, '/home/user/.agent-loft')],
    [
      'loftd-remote-node-runtime:stage',
      createExecProbedStageCommand(POSIX_HOST, '/tmp/runtime-stage')
    ],
    [
      'loftd-remote-node-runtime:probe',
      probeRemoteNodeRuntimeCommand(POSIX_HOST, '/home/user/.agent-loft/node', NODE_TARGET)
    ],
    [
      'loftd-remote-node-runtime:present',
      remoteNodeRuntimePresentCommand(POSIX_HOST, '/home/user/.agent-loft/node', true)
    ],
    [
      'loftd-remote-node-runtime:promote',
      promoteRemoteNodeRuntimeCommand(POSIX_HOST, {
        stageDir: '/tmp/stage',
        archive: 'node.tar.gz',
        runtimeDir: '/home/user/.agent-loft/node',
        target: NODE_TARGET,
        token: 'tok1'
      })
    ],
    [
      'loftd-remote-node-runtime:recheck-promote',
      recheckAndPromoteRemoteNodeRuntimeCommand(POSIX_HOST, {
        stageDir: '/tmp/stage',
        archive: 'node.tar.gz',
        runtimeDir: '/home/user/.agent-loft/node',
        target: NODE_TARGET,
        token: 'tok1'
      })
    ],
    [
      'loftd-remote-node-runtime-recorded-probe:local',
      recordedNodeRuntimeProbeCommand(POSIX_HOST, '/home/user/.agent-loft/node', '0'.repeat(64))
    ],
    [
      'loftd-remote-node-runtime-recorded-probe:remote',
      recordedRemoteNodeRuntimeProbeCommand(POSIX_HOST, '/home/user/.agent-loft/node', NODE_TARGET)
    ],
    [
      'remote-node-runtime-host-download',
      hostDownloadNodeRuntimeCommand(POSIX_HOST, {
        stageDir: '/tmp/stage',
        target: NODE_TARGET
      })
    ],
    [
      'remote-node-runtime-store-lock',
      posixReleaseOwnedLockCommand(POSIX_HOST, '/tmp/store.lock', {
        fileName: 'owner.json',
        token: 'owner-1'
      })
    ],
    ['loftd-stdio-bridge:posix', loftdPosixStdioBridgeCommand(6768)],
    ['loftd-stdio-bridge:bash', loftdBashStdioBridgeCommand(6768)],
    [
      'loftd-state-snapshot:capture',
      captureLoftdStateSnapshotCommand(
        POSIX_HOST,
        '/home/user/.config/agent-loft',
        '/tmp/snap',
        '/home/user/.agent-loft'
      )
    ],
    [
      'loftd-state-snapshot:probe',
      probeLoftdStateSnapshotCommand(POSIX_HOST, '/tmp/snap', '/home/user/.agent-loft')
    ],
    [
      'loftd-state-snapshot:restore',
      restoreLoftdStateSnapshotCommand(
        POSIX_HOST,
        '/home/user/.config/agent-loft',
        '/tmp/snap',
        '/home/user/.agent-loft'
      )
    ],
    [
      'loftd-state-snapshot:clear',
      clearLoftdStateSnapshotMembersCommand(
        POSIX_HOST,
        '/home/user/.config/agent-loft',
        '/home/user/.agent-loft'
      )
    ],
    [
      'loftd-state-snapshot:compare',
      compareLoftdStateSnapshotCommand(
        POSIX_HOST,
        '/home/user/.config/agent-loft',
        '/tmp/snap',
        '/home/user/.agent-loft'
      )
    ],
    ['wsl-pane-cd-command', buildWslPaneCdCommand('C:\\Users\\dev\\repo')],
    ['ssh-remote-node-probe-script', REMOTE_NODE_PATH_PROBE_SCRIPT],
    [
      'wsl-loftd-connect-state-snapshot',
      wslLoftdConnectStateCommand(POSIX_HOST, {
        activation: '/home/user/.agent-loft/activation.json',
        transaction: '/home/user/.agent-loft/transaction.json',
        instanceLock: '/home/user/.config/agent-loft/orcad.lock',
        fence: '/home/user/.agent-loft/fence.lock'
      })
    ],
    ['wsl-shell-cwd-report', SH_WSL_ENV_FILE],
    [
      'cli-dev-launcher',
      buildUnixCliLauncher(
        '/app/electron',
        '/app/out/cli/index.js',
        '/tmp/user-data',
        '/tmp/bin/loft'
      )
    ],
    ['linux-bare-loft-dispatcher:cli', buildBareLoftCliScript('/usr/local/bin/agent-loft')],
    [
      'linux-bare-loft-dispatcher:dispatcher',
      buildBareLoftDispatcherScript('/usr/local/bin/agent-loft')
    ],
    ['wsl-cli-scripts:interop', wslInteropRecoveryScript()],
    ['wsl-cli-scripts:launcher', buildWslLauncher('C:\\Program Files\\Agent Loft\\loft.cmd')],
    [
      'wsl-cli-scripts:colocated',
      buildColocatedWslLauncher(
        'C:\\Program Files\\Agent Loft\\loft.cmd',
        'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe'
      )
    ],
    ['wsl-login-shell-command', buildWslLoginShellCommand('echo ok')],
    [
      'wsl-login-shell-command:captured',
      buildWslCapturedLoginShellCommand('echo ok', 'nonce1').command
    ],
    ['wsl-login-shell-command:interactive', buildWslInteractiveLoginShellCommand()]
  ]
}

describe('generated POSIX shell script variable bindings', () => {
  it('catches split LHS/RHS bugs when a variable read diverges from its assignment', () => {
    const broken = [
      '#!/bin/sh',
      'orca_hook_cache_id=$ORCA_PANE_KEY',
      'orca_line=abc',
      'printf "%s %s %s\\n" "$loft_hook_cache_id" "${loft_line%c}" "${#loft_line}"'
    ].join('\n')
    expect(findUnboundShellReads(broken)).toEqual(['loft_hook_cache_id', 'loft_line'])

    const healthy = [
      '#!/bin/sh',
      'orca_hook_cache_id=$ORCA_PANE_KEY',
      'printf "%s\\n" "$orca_hook_cache_id" "$1" "${HOME}"'
    ].join('\n')
    expect(findUnboundShellReads(healthy)).toEqual([])
  })

  it('has zero unbound variable reads in every generated POSIX shell script on main', () => {
    const failures = []
    for (const [name, script] of buildAllGeneratedShellScripts()) {
      const unbound = findUnboundShellReads(script)
      if (unbound.length > 0) {
        failures.push(`${name}: unbound reads [${unbound.join(', ')}]`)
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

  it('preserves every lowercase orca_*/orcad_* shell variable binding across C4 transform', () => {
    const scriptSourceFiles = [
      'src/main/workspaces/removal/wsl-worktree-marker-script.ts',
      'src/main/agent-hooks/installation/scripts/hook-post-command.ts',
      'src/main/agent-hooks/installation/scripts/hook-process-capture.ts',
      'src/main/agent-hooks/installation/scripts/hook-stdin-contract.ts',
      'src/main/agent-hooks/installation/scripts/posix-hook-curl-config.ts',
      'src/main/claude/hooks/statusline-script.ts',
      'src/main/claude/hooks/claude-hook-decision-script.ts',
      'src/main/antigravity/tui-state-script.ts',
      'src/main/antigravity/hook-script.ts',
      'src/main/managed-server/install/remote-node-runtime-host-download.ts',
      'src/main/managed-server/install/loftd-remote-node-runtime-commands.ts',
      'src/main/managed-server/install/loftd-remote-build-hash.ts',
      'src/main/managed-server/install/loftd-remote-node-runtime-recorded-probe.ts',
      'src/main/managed-server/install/remote-node-runtime-store-lock.ts',
      'src/main/managed-server/host-state/loftd-state-snapshot.ts',
      'src/main/managed-server/lifecycle/loftd-stdio-bridge-script.ts',
      'src/main/providers/shell-launch/windows/wsl-pane-cd-command.ts',
      'src/main/ssh/remote-host/node-toolchain/ssh-remote-node-probe-script.ts',
      'src/main/wsl/loftd/wsl-loftd-connect-state-snapshot.ts',
      'src/main/wsl/filesystem/wsl-guest-drive-path.ts'
    ]
    const texts = new Map([
      [FROZEN_FILE, readFileSync(path.join(REPO, FROZEN_FILE), 'utf8')],
      ...scriptSourceFiles.map((f) => [f, readFileSync(path.join(REPO, f), 'utf8')])
    ])
    const ctx = treeContext([...texts.keys()], texts)
    const introducedLoftVars = []
    for (const file of scriptSourceFiles) {
      const before = texts.get(file)
      const matches = analyzeFile(file, before, { ...ctx, fileWords: new Set() })
      const after = applyMatches(before, matches, 'c4')
      // C4 must never introduce `$loft_*` or `${loft_*` or `$loftd_*` reads into shell script sources.
      for (const m of after.matchAll(/\$(?:\{[#!]?)?(_*loftd?_[a-z][a-z0-9_]*)/g)) {
        if (!before.includes(m[0])) {
          introducedLoftVars.push(`${file}: ${m[0]}`)
        }
      }
    }
    expect(introducedLoftVars).toEqual([])
  })
})
