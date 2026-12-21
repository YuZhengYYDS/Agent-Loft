import { ANTIGRAVITY_TUI_CONVERSATION_EVENT } from '../../shared/agent-hook-listener/providers/antigravity/antigravity-event-rules'
import { AGENT_HOOK_METADATA_CACHE_DIR } from '../../shared/agent-hook-listener/transport/agent-hook-spool'
import { WINDOWS_NATIVE_HOOK_EXECUTABLE_NAME } from '../agent-hooks/installation/commands/windows-native-hook-executable'
import { buildPosixFormHookPostCommand } from '../agent-hooks/installation/scripts/hook-post-command'
import { buildHookProcessCapture } from '../agent-hooks/installation/scripts/hook-process-capture'
import {
  buildWindowsHookEnvironmentGuardLines,
  WINDOWS_HOOK_ENDPOINT_LOAD_COMMAND,
  buildWindowsHookSetlocalLines
} from '../agent-hooks/installation/scripts/hook-stdin-contract'

const ANTIGRAVITY_NATIVE_HANDLED_EXIT_CODE = 17

// Report idle TUI conversation switches (/resume, /clear) silently so agy leaves title/statusLine untouched.
export function getAntigravityTuiStateScript(
  target: 'local' | 'posix' = 'local',
  windowsRuntimePath = process.execPath
): string {
  if (target === 'local' && process.platform === 'win32') {
    return [
      '@echo off',
      ...buildWindowsHookSetlocalLines(),
      'if "%AGENT_LOFT_PANE_KEY%"=="" exit /b 0',
      `set "AGENT_LOFT_ANTIGRAVITY_EVENT=${ANTIGRAVITY_TUI_CONVERSATION_EVENT}"`,
      WINDOWS_HOOK_ENDPOINT_LOAD_COMMAND,
      ...buildWindowsHookEnvironmentGuardLines(),
      `if exist "%~dp0${WINDOWS_NATIVE_HOOK_EXECUTABLE_NAME}" (`,
      `  "%~dp0${WINDOWS_NATIVE_HOOK_EXECUTABLE_NAME}" antigravity >nul 2>nul`,
      `  if errorlevel ${ANTIGRAVITY_NATIVE_HANDLED_EXIT_CODE} if not errorlevel ${ANTIGRAVITY_NATIVE_HANDLED_EXIT_CODE + 1} exit /b 0`,
      '  if not errorlevel 0 exit /b 0',
      ')',
      'set "ELECTRON_RUN_AS_NODE=1"',
      'set "BUN_BE_BUN=1"',
      'set "BUN_OPTIONS="',
      `if not defined AGENT_LOFT_AGENT_HOOK_NODE set "AGENT_LOFT_AGENT_HOOK_NODE=${windowsRuntimePath.replaceAll('%', '%%')}"`,
      'pushd "%~dp0" >nul 2>nul || exit /b 0',
      '"%AGENT_LOFT_AGENT_HOOK_NODE%" "%~dp0antigravity-hook-post.cjs" >nul 2>nul',
      'popd >nul 2>nul',
      'exit /b 0',
      ''
    ].join('\r\n')
  }

  return [
    '#!/bin/sh',
    '[ -n "${AGENT_LOFT_PANE_KEY:-}" ] || exit 0',
    'payload=',
    'while IFS= read -r loft_line || [ -n "$loft_line" ]; do payload="${payload}${loft_line}"; [ "${#payload}" -le 65536 ] || exit 0; done',
    'case "$payload" in *\'"agent_state":"idle"\'*|*\'"agent_state": "idle"\'*) ;; *) exit 0 ;; esac',
    'loft_conv_id=',
    'case "$payload" in *\'"conversation_id":"\'*) loft_conv_id=${payload#*\'"conversation_id":"\'} ; loft_conv_id=${loft_conv_id%%\'"\'*} ;; *\'"conversation_id": "\'*) loft_conv_id=${payload#*\'"conversation_id": "\'} ; loft_conv_id=${loft_conv_id%%\'"\'*} ;; esac',
    'case "$loft_conv_id" in [0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f]-[0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f]-[0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f]-[0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f]-[0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f][0-9A-Fa-f]) ;; *) exit 0 ;; esac',
    '[ -n "$AGENT_LOFT_AGENT_HOOK_ENDPOINT" ] && [ -r "$AGENT_LOFT_AGENT_HOOK_ENDPOINT" ] && . "$AGENT_LOFT_AGENT_HOOK_ENDPOINT" 2>/dev/null || :',
    '[ -n "$AGENT_LOFT_AGENT_HOOK_PORT" ] && [ -n "$AGENT_LOFT_AGENT_HOOK_TOKEN" ] || exit 0',
    'loft_stamp_file=',
    'loft_stamp_val="${AGENT_LOFT_AGENT_HOOK_PORT}:${AGENT_LOFT_HOOK_AGENT_PID:-}:${loft_conv_id}"',
    'if [ -r "${AGENT_LOFT_AGENT_HOOK_ENDPOINT:-}" ]; then',
    '  loft_stamp_id=$AGENT_LOFT_PANE_KEY',
    '  while :; do case "$loft_stamp_id" in *[/:]*) loft_stamp_id="${loft_stamp_id%%[/:]*}_${loft_stamp_id#*[/:]}" ;; *) break ;; esac; done',
    '  case "$loft_stamp_id" in',
    "    ''|*[!A-Za-z0-9._-]*) ;;",
    '    *)',
    `      loft_stamp_dir="\${AGENT_LOFT_AGENT_HOOK_ENDPOINT%/*}/${AGENT_HOOK_METADATA_CACHE_DIR}"`,
    '      loft_stamp_file="${loft_stamp_dir}/agy-conv-${loft_stamp_id}"',
    '      loft_stamp_prev=',
    '      [ -r "$loft_stamp_file" ] && IFS= read -r loft_stamp_prev <"$loft_stamp_file" 2>/dev/null || :',
    '      [ "$loft_stamp_prev" = "$loft_stamp_val" ] && exit 0 ;;',
    '  esac',
    'fi',
    ...buildHookProcessCapture(),
    `AGENT_LOFT_ANTIGRAVITY_EVENT=${ANTIGRAVITY_TUI_CONVERSATION_EVENT}`,
    'payload="{\\"conversation_id\\":\\"${loft_conv_id}\\",\\"agent_state\\":\\"idle\\"}"',
    ...buildPosixFormHookPostCommand({
      pathname: '/hook/antigravity',
      includeLaunchToken: true,
      dataUrlencodeFields: [
        'paneKey=${AGENT_LOFT_PANE_KEY}',
        'tabId=${AGENT_LOFT_TAB_ID}',
        'worktreeId=${AGENT_LOFT_WORKTREE_ID}',
        'env=${AGENT_LOFT_AGENT_HOOK_ENV}',
        'version=${AGENT_LOFT_AGENT_HOOK_VERSION}',
        'hook_event_name=${AGENT_LOFT_ANTIGRAVITY_EVENT}',
        'agentProcess=${loft_agent_process}',
        'tmuxPane=${loft_tmux_pane}'
      ],
      failOnHttpError: true,
      suffix: ' >/dev/null 2>&1'
    }),
    'if [ "$?" -eq 0 ] && [ -n "$loft_stamp_file" ]; then',
    '  [ -d "$loft_stamp_dir" ] || mkdir -m 700 "$loft_stamp_dir" 2>/dev/null || :',
    '  umask 077',
    '  printf \'%s\\n\' "$loft_stamp_val" >"${loft_stamp_file}.$$" 2>/dev/null && mv -f "${loft_stamp_file}.$$" "$loft_stamp_file" 2>/dev/null || rm -f "${loft_stamp_file}.$$" 2>/dev/null',
    'fi',
    'exit 0',
    ''
  ].join('\n')
}
