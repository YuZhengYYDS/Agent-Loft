import { buildPosixFormHookPostCommand } from '../agent-hooks/installation/scripts/hook-post-command'
import { AGENT_LOFT_AGENT_HOOKS_DISABLED_ENV } from '../../shared/agent-hook-listener/transport/agent-hook-suppression-env'
import { buildPosixScrubSafeEnvRestoreLines } from '../../shared/agent-hook-listener/transport/agent-hook-scrub-safe-env'
import { buildWindowsAgentHookPostCommand } from '../agent-hooks/installation/commands/windows-agent-hook-post-command'
import {
  WINDOWS_HOOK_ENDPOINT_LOAD_COMMAND,
  buildPosixHookPayloadCapture,
  buildPosixHookSpoolLines,
  buildWindowsHookEnvironmentGuardLines,
  buildWindowsHookSetlocalLines
} from '../agent-hooks/installation/scripts/hook-stdin-contract'
import { LEGACY_PANE_ENV_NAMES } from '../../shared/legacy/orca-persisted-names'

export type CommandCodeManagedScriptTarget = 'local' | 'posix'

export function buildCommandCodeManagedScript(
  target: CommandCodeManagedScriptTarget = 'local'
): string {
  if (target === 'local' && process.platform === 'win32') {
    return [
      '@echo off',
      ...buildWindowsHookSetlocalLines(),
      `if "%${AGENT_LOFT_AGENT_HOOKS_DISABLED_ENV}%"=="1" exit /b 0`,
      // The pane may still carry a port and token from before Agent Loft restarted.
      WINDOWS_HOOK_ENDPOINT_LOAD_COMMAND,
      'if "%AGENT_LOFT_AGENT_HOOK_TOKEN%"=="" if not "%AGENT_LOFT_AGENT_HOOK_PORT%"=="" call :sourceEndpointByPort',
      ...buildWindowsHookEnvironmentGuardLines(),
      buildWindowsAgentHookPostCommand('command-code'),
      'exit /b 0',
      ':sourceEndpointByPort',
      'if not defined APPDATA exit /b 0',
      // CALL reparses arguments, so pass paths through variables and read the port without a child cmd.
      'set "AGENT_LOFT_COMMAND_CODE_ENDPOINT_DIR=%APPDATA%\\orca-dev\\agent-hooks"',
      'call :scanEndpointDir',
      // Per-worktree profiles live one level down; FOR /R needs a literal root.
      'if not defined AGENT_LOFT_AGENT_HOOK_TOKEN if exist "%APPDATA%\\orca-dev-wt" for /d %%D in ("%APPDATA%\\orca-dev-wt\\*") do (',
      '  set "AGENT_LOFT_COMMAND_CODE_ENDPOINT_DIR=%%~fD\\agent-hooks"',
      '  call :scanEndpointDir',
      ')',
      'set "AGENT_LOFT_COMMAND_CODE_ENDPOINT_DIR=%APPDATA%\\orca\\agent-hooks"',
      'call :scanEndpointDir',
      'exit /b 0',
      ':scanEndpointDir',
      'if defined AGENT_LOFT_AGENT_HOOK_TOKEN exit /b 0',
      'if exist "%AGENT_LOFT_COMMAND_CODE_ENDPOINT_DIR%" for /r "%AGENT_LOFT_COMMAND_CODE_ENDPOINT_DIR%" %%F in (endpoint.cmd) do if exist "%%~fF" (',
      '  set "AGENT_LOFT_COMMAND_CODE_ENDPOINT_FILE=%%~fF"',
      // A candidate can be locked or disappear between enumeration and FOR /F.
      '  call :maybeSourceEndpoint 2>nul',
      ')',
      'exit /b 0',
      ':maybeSourceEndpoint',
      'if defined AGENT_LOFT_AGENT_HOOK_TOKEN exit /b 0',
      'for /f "usebackq tokens=1,* delims==" %%K in ("%AGENT_LOFT_COMMAND_CODE_ENDPOINT_FILE%") do if "%%K"=="set AGENT_LOFT_AGENT_HOOK_PORT" if "%%L"=="%AGENT_LOFT_AGENT_HOOK_PORT%" call "%%AGENT_LOFT_COMMAND_CODE_ENDPOINT_FILE%%" 2>nul',
      'exit /b 0',
      ''
    ].join('\r\n')
  }

  return [
    '#!/bin/sh',
    // Command Code strips TOKEN-named variables from hook env; pane identity survives.
    ...buildPosixScrubSafeEnvRestoreLines(),
    ...buildPosixHookPayloadCapture(),
    `if [ "\${${AGENT_LOFT_AGENT_HOOKS_DISABLED_ENV}:-}" = 1 ]; then exit 0; fi`,
    ...buildPosixHookSpoolLines('command-code'),
    '__loft_read_ancestor_var() {',
    '  __loft_name="$1"',
    '  __loft_pid="${PPID:-}"',
    '  while [ -n "$__loft_pid" ] && [ "$__loft_pid" != "0" ] && [ "$__loft_pid" != "1" ]; do',
    '    __loft_env=""',
    '    if [ -r "/proc/$__loft_pid/environ" ]; then',
    '      __loft_env=$(tr "\\000" "\\n" < "/proc/$__loft_pid/environ" 2>/dev/null)',
    '    fi',
    '    if [ -z "$__loft_env" ]; then',
    '      __loft_env=$(ps eww -p "$__loft_pid" -o command= 2>/dev/null | tr " " "\\n")',
    '    fi',
    // A scrubbed hook may recover identity, but must never cross a background launch.
    `    if printf '%s\\n' "$__loft_env" | grep -qx -e '${AGENT_LOFT_AGENT_HOOKS_DISABLED_ENV}=1'; then return 1; fi`,
    '    __loft_value=$(printf "%s\\n" "$__loft_env" | sed -n "s/^${__loft_name}=//p" | head -n 1)',
    '    if [ -n "$__loft_value" ]; then',
    '      printf "%s\\n" "$__loft_value"',
    '      return 0',
    '    fi',
    '    __loft_pid=$(ps -o ppid= -p "$__loft_pid" 2>/dev/null | tr -d " ")',
    '  done',
    '  return 1',
    '}',
    '__loft_fill_token_from_ancestor() {',
    `  __loft_value=$(__loft_read_ancestor_var AGENT_LOFT_AGENT_HOOK_TOKEN || __loft_read_ancestor_var ${LEGACY_PANE_ENV_NAMES.AGENT_LOFT_AGENT_HOOK_TOKEN}) || return 0`,
    '  [ -n "$__loft_value" ] && export "AGENT_LOFT_AGENT_HOOK_TOKEN=$__loft_value"',
    '}',
    '__loft_endpoint_value() {',
    '  __loft_endpoint_name="$1"',
    '  __loft_endpoint_path="$2"',
    '  sed -n "s/^${__loft_endpoint_name}=//p" "$__loft_endpoint_path" 2>/dev/null | head -n 1',
    '}',
    '__loft_fill_from_endpoint_file() {',
    '  __loft_endpoint_path="$1"',
    '  [ -r "$__loft_endpoint_path" ] || return 0',
    '  __loft_endpoint_port=$(__loft_endpoint_value AGENT_LOFT_AGENT_HOOK_PORT "$__loft_endpoint_path")',
    '  if [ -n "${AGENT_LOFT_AGENT_HOOK_PORT:-}" ] && [ -n "$__loft_endpoint_port" ] && [ "$__loft_endpoint_port" != "$AGENT_LOFT_AGENT_HOOK_PORT" ]; then',
    '    if [ "$__loft_endpoint_path" = "${AGENT_LOFT_AGENT_HOOK_ENDPOINT:-}" ]; then AGENT_LOFT_AGENT_HOOK_ENDPOINT=; fi',
    '    return 0',
    '  fi',
    '  for __loft_endpoint_name in AGENT_LOFT_AGENT_HOOK_PORT AGENT_LOFT_AGENT_HOOK_TOKEN AGENT_LOFT_AGENT_HOOK_ENV AGENT_LOFT_AGENT_HOOK_VERSION; do',
    '    eval "__loft_current=\\${$__loft_endpoint_name:-}"',
    '    [ -z "$__loft_current" ] || continue',
    '    __loft_endpoint_value=$(__loft_endpoint_value "$__loft_endpoint_name" "$__loft_endpoint_path")',
    '    [ -n "$__loft_endpoint_value" ] && export "$__loft_endpoint_name=$__loft_endpoint_value"',
    '  done',
    '}',
    'if [ -n "$AGENT_LOFT_AGENT_HOOK_ENDPOINT" ] && [ -r "$AGENT_LOFT_AGENT_HOOK_ENDPOINT" ]; then',
    '  __loft_fill_from_endpoint_file "$AGENT_LOFT_AGENT_HOOK_ENDPOINT"',
    'fi',
    '# Recover stripped token metadata by matching the preserved loopback port.',
    'if [ -z "$AGENT_LOFT_AGENT_HOOK_TOKEN" ] && [ -n "$AGENT_LOFT_AGENT_HOOK_PORT" ]; then',
    '  for endpoint in \\',
    '    "$HOME/Library/Application Support/orca-dev/agent-hooks"/*/endpoint.env \\',
    '    "$HOME/Library/Application Support/orca-dev/agent-hooks/endpoint.env" \\',
    '    "${XDG_CONFIG_HOME:-$HOME/.config}/orca-dev/agent-hooks"/*/endpoint.env \\',
    '    "${XDG_CONFIG_HOME:-$HOME/.config}/orca-dev/agent-hooks/endpoint.env" \\',
    '    "$HOME/Library/Application Support/orca-dev-wt"/*/agent-hooks/*/endpoint.env \\',
    '    "${XDG_CONFIG_HOME:-$HOME/.config}/orca-dev-wt"/*/agent-hooks/*/endpoint.env \\',
    '    "$HOME/Library/Application Support/orca/agent-hooks/endpoint.env" \\',
    '    "${XDG_CONFIG_HOME:-$HOME/.config}/orca/agent-hooks/endpoint.env"; do',
    '    [ -r "$endpoint" ] || continue',
    '    endpoint_port=$(sed -n "s/^AGENT_LOFT_AGENT_HOOK_PORT=//p" "$endpoint" | head -n 1)',
    '    if [ "$endpoint_port" = "$AGENT_LOFT_AGENT_HOOK_PORT" ]; then',
    '      __loft_fill_from_endpoint_file "$endpoint"',
    '      AGENT_LOFT_AGENT_HOOK_ENDPOINT="$endpoint"',
    '      break',
    '    fi',
    '  done',
    'fi',
    // Last resort for hosts without an endpoint file: read only the token from the parent TUI.
    'if [ -z "$AGENT_LOFT_AGENT_HOOK_TOKEN" ] && [ -n "$AGENT_LOFT_PANE_KEY" ] && [ -n "$AGENT_LOFT_AGENT_HOOK_PORT" ]; then',
    '  AGENT_LOFT_AGENT_HOOK_ENDPOINT=',
    '  __loft_fill_token_from_ancestor',
    'fi',
    'if [ -z "$AGENT_LOFT_AGENT_HOOK_PORT" ] || [ -z "$AGENT_LOFT_AGENT_HOOK_TOKEN" ] || [ -z "$AGENT_LOFT_PANE_KEY" ]; then',
    '  spool_hook_event',
    '  exit 0',
    'fi',
    // Bound stalled posts and keep payloads and tokens off curl argv.
    ...buildPosixFormHookPostCommand({
      pathname: '/hook/command-code',
      includeLaunchToken: true,
      dataUrlencodeFields: [
        'paneKey=${AGENT_LOFT_PANE_KEY}',
        'tabId=${AGENT_LOFT_TAB_ID}',
        'worktreeId=${AGENT_LOFT_WORKTREE_ID}',
        'env=${AGENT_LOFT_AGENT_HOOK_ENV}',
        'version=${AGENT_LOFT_AGENT_HOOK_VERSION}'
      ],
      suffix: ' >/dev/null 2>&1 || spool_hook_event'
    }),
    'exit 0',
    ''
  ].join('\n')
}
