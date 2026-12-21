import { buildPosixFormHookPostCommand } from '../agent-hooks/installation/scripts/hook-post-command'
import { buildWindowsAgentHookPostCommand } from '../agent-hooks/installation/commands/windows-agent-hook-post-command'
import { getSharedManagedScriptPath } from '../agent-hooks/installation/scripts/managed-hook-script-path'
import {
  WINDOWS_HOOK_ENDPOINT_LOAD_COMMAND,
  buildPosixHookPayloadCapture,
  buildPosixHookSpoolLines,
  buildWindowsHookEnvironmentGuardLines,
  buildWindowsHookSetlocalLines
} from '../agent-hooks/installation/scripts/hook-stdin-contract'

export function getManagedScriptFileName(): string {
  return process.platform === 'win32' ? 'copilot-hook.cmd' : 'copilot-hook.sh'
}

export function getManagedScriptPath(): string {
  return getSharedManagedScriptPath(getManagedScriptFileName())
}

export function getManagedScript(target: 'local' | 'posix' = 'local'): string {
  if (target === 'local' && process.platform === 'win32') {
    return [
      '@echo off',
      ...buildWindowsHookSetlocalLines(),
      // Why: Copilot consumes stdout for some hooks, so answer before any guard can exit.
      'echo {}',
      // Why: the direct registration passes the event as %1; the encoded fallback sets the env var.
      'if not "%~1"=="" set "AGENT_LOFT_COPILOT_HOOK_EVENT=%~1"',
      // Why: refresh endpoint coordinates for PTYs surviving an Agent Loft restart.
      WINDOWS_HOOK_ENDPOINT_LOAD_COMMAND,
      ...buildWindowsHookEnvironmentGuardLines(),
      buildWindowsAgentHookPostCommand('copilot', [
        '  --data-urlencode "hookEventName=%AGENT_LOFT_COPILOT_HOOK_EVENT%" ^'
      ]),
      'exit /b 0',
      ''
    ].join('\r\n')
  }

  return [
    '#!/bin/sh',
    "printf '{}\\n'",
    ...buildPosixHookPayloadCapture(),
    ...buildPosixHookSpoolLines('copilot'),
    // Answer Copilot before endpoint refresh, stdin parsing or posting can fail.
    'if [ -n "$AGENT_LOFT_AGENT_HOOK_ENDPOINT" ] && [ -r "$AGENT_LOFT_AGENT_HOOK_ENDPOINT" ]; then',
    '  . "$AGENT_LOFT_AGENT_HOOK_ENDPOINT" 2>/dev/null || :',
    'fi',
    'if [ -z "$AGENT_LOFT_AGENT_HOOK_PORT" ] || [ -z "$AGENT_LOFT_AGENT_HOOK_TOKEN" ] || [ -z "$AGENT_LOFT_PANE_KEY" ]; then',
    '  spool_hook_event',
    '  exit 0',
    'fi',
    // Keep large tool payloads and tokens off curl's command line.
    ...buildPosixFormHookPostCommand({
      pathname: '/hook/copilot',
      includeLaunchToken: true,
      dataUrlencodeFields: [
        'paneKey=${AGENT_LOFT_PANE_KEY}',
        'tabId=${AGENT_LOFT_TAB_ID}',
        'worktreeId=${AGENT_LOFT_WORKTREE_ID}',
        'hookEventName=${AGENT_LOFT_COPILOT_HOOK_EVENT}',
        'env=${AGENT_LOFT_AGENT_HOOK_ENV}',
        'version=${AGENT_LOFT_AGENT_HOOK_VERSION}'
      ],
      suffix: ' >/dev/null 2>&1 || spool_hook_event'
    }),
    'exit 0',
    ''
  ].join('\n')
}
