import {
  WINDOWS_CLAUDE_BACKGROUND_JOB_GUARD,
  buildPosixClaudeBackgroundJobGuardLines
} from '../../agent-hooks/installation/scripts/claude-background-job-guard'
import { buildPosixFormHookPostCommand } from '../../agent-hooks/installation/scripts/hook-post-command'
import {
  WINDOWS_HOOK_ENDPOINT_LOAD_COMMAND,
  WINDOWS_HOOK_STDIN_READER,
  buildWindowsHookSetlocalLines
} from '../../agent-hooks/installation/scripts/hook-stdin-contract'
import {
  CLAUDE_STATUSLINE_MIN_POST_INTERVAL_SECONDS,
  CLAUDE_STATUSLINE_PATHNAME
} from '../../../shared/agent-usage/rate-limits/claude-statusline-rate-limits'
import { wrapWindowsDirectCmdHookCommand } from '../../agent-hooks/installation/commands/windows-direct-cmd-hook-command'
import { getManagedCommand } from './hook-settings'

const STATUSLINE_CLEANUP_LABEL = 'loft_statusline_cleanup'
const STATUSLINE_PROBE_LABEL = 'loft_statusline_probe'

// PowerShell needs a bare safe path; unsafe paths keep runtime HOME to avoid per-tick PowerShell spawns.
export function getManagedStatusLineCommand(scriptPath: string): string {
  return (
    (process.platform === 'win32' ? wrapWindowsDirectCmdHookCommand(scriptPath) : null) ??
    getManagedCommand(scriptPath)
  )
}

// Forward live usage without OAuth polling; emit no stdout to preserve the terminal statusline.
export function getManagedStatusLineScript(target: 'local' | 'posix' = 'local'): string {
  if (target === 'local' && process.platform === 'win32') {
    return [
      '@echo off',
      ...buildWindowsHookSetlocalLines(),
      WINDOWS_CLAUDE_BACKGROUND_JOB_GUARD,
      // Endpoint refresh never sets the pane key, so this guard can precede stdin capture.
      'if "%AGENT_LOFT_PANE_KEY%"=="" exit /b 0',
      // UUID suffixes and sanitized legacy delimiters keep filenames safe.
      'set "AGENT_LOFT_STATUSLINE_PANE_ID=%AGENT_LOFT_PANE_KEY:~-36%"',
      'set "AGENT_LOFT_STATUSLINE_PANE_ID=%AGENT_LOFT_STATUSLINE_PANE_ID::=_%"',
      // Buffer before spawning curl; per-pane names avoid same-second %RANDOM% collisions.
      'set "AGENT_LOFT_STATUSLINE_PAYLOAD_FILE=%TEMP%\\loft-claude-statusline-%AGENT_LOFT_STATUSLINE_PANE_ID%.tmp"',
      `${WINDOWS_HOOK_STDIN_READER} >"%AGENT_LOFT_STATUSLINE_PAYLOAD_FILE%" 2>nul`,
      // Builtin throttling avoids findstr and curl spawns on streaming ticks.
      'set "AGENT_LOFT_STATUSLINE_STAMP_FILE=%TEMP%\\loft-claude-statusline-last-%AGENT_LOFT_STATUSLINE_PANE_ID%.tmp"',
      'set "AGENT_LOFT_STATUSLINE_NOW="',
      'set "AGENT_LOFT_STATUSLINE_TIME=%TIME: =0%"',
      'for /f "tokens=1-3 delims=:.," %%a in ("%AGENT_LOFT_STATUSLINE_TIME%") do set /a "AGENT_LOFT_STATUSLINE_NOW=(1%%a %% 100)*3600+(1%%b %% 100)*60+(1%%c %% 100)" 2>nul',
      'set "AGENT_LOFT_STATUSLINE_LAST="',
      'set "AGENT_LOFT_STATUSLINE_ELAPSED="',
      'if exist "%AGENT_LOFT_STATUSLINE_STAMP_FILE%" set /p AGENT_LOFT_STATUSLINE_LAST=<"%AGENT_LOFT_STATUSLINE_STAMP_FILE%"',
      'if defined AGENT_LOFT_STATUSLINE_LAST for /f "delims=0123456789" %%d in ("%AGENT_LOFT_STATUSLINE_LAST%") do set "AGENT_LOFT_STATUSLINE_LAST="',
      'if defined AGENT_LOFT_STATUSLINE_NOW if defined AGENT_LOFT_STATUSLINE_LAST set /a "AGENT_LOFT_STATUSLINE_ELAPSED=AGENT_LOFT_STATUSLINE_NOW-AGENT_LOFT_STATUSLINE_LAST" 2>nul',
      `if not defined AGENT_LOFT_STATUSLINE_ELAPSED goto :${STATUSLINE_PROBE_LABEL}`,
      `if %AGENT_LOFT_STATUSLINE_ELAPSED% GEQ 0 if %AGENT_LOFT_STATUSLINE_ELAPSED% LSS ${CLAUDE_STATUSLINE_MIN_POST_INTERVAL_SECONDS} goto :${STATUSLINE_CLEANUP_LABEL}`,
      `:${STATUSLINE_PROBE_LABEL}`,
      // Non-subscriber payloads lack rate_limits; skip their endpoint lookup and curl spawn.
      // Escaped quotes match the JSON key, avoiding false matches in paths.
      '"%SystemRoot%\\System32\\findstr.exe" /c:\\"rate_limits\\" "%AGENT_LOFT_STATUSLINE_PAYLOAD_FILE%" >nul 2>nul',
      `if errorlevel 1 goto :${STATUSLINE_CLEANUP_LABEL}`,
      // Refresh stale endpoint coordinates after Agent Loft restarts, falling back to PTY env.
      WINDOWS_HOOK_ENDPOINT_LOAD_COMMAND,
      `if "%AGENT_LOFT_AGENT_HOOK_PORT%"=="" goto :${STATUSLINE_CLEANUP_LABEL}`,
      `if "%AGENT_LOFT_AGENT_HOOK_TOKEN%"=="" goto :${STATUSLINE_CLEANUP_LABEL}`,
      // Stamp only eligible posts so skipped ticks never postpone the next post.
      'if defined AGENT_LOFT_STATUSLINE_NOW (>"%AGENT_LOFT_STATUSLINE_STAMP_FILE%" echo %AGENT_LOFT_STATUSLINE_NOW%)',
      // An always-defined field posts empty configDir when unset, rather than a literal %VAR%.
      'set "AGENT_LOFT_STATUSLINE_CONFIG_DIR_FIELD=configDir="',
      'if defined CLAUDE_CONFIG_DIR set "AGENT_LOFT_STATUSLINE_CONFIG_DIR_FIELD=configDir=%CLAUDE_CONFIG_DIR%"',
      'set "AGENT_LOFT_HOOK_CURL_CFG="',
      'if defined AGENT_LOFT_AGENT_HOOK_CURL_CONFIG if exist "%AGENT_LOFT_AGENT_HOOK_CURL_CONFIG%" set "AGENT_LOFT_HOOK_CURL_CFG=%AGENT_LOFT_AGENT_HOOK_CURL_CONFIG%"',
      'if defined AGENT_LOFT_HOOK_CURL_CFG (',
      [
        '  "%SystemRoot%\\System32\\curl.exe" -sS -X POST',
        `"http://127.0.0.1:%AGENT_LOFT_AGENT_HOOK_PORT%${CLAUDE_STATUSLINE_PATHNAME}"`,
        '--connect-timeout 0.5 --max-time 1.5 --noproxy "127.0.0.1"',
        '-H "Content-Type: application/x-www-form-urlencoded"',
        '-K "%AGENT_LOFT_HOOK_CURL_CFG%"',
        '--data-urlencode "paneKey=%AGENT_LOFT_PANE_KEY%"',
        '--data-urlencode "%AGENT_LOFT_STATUSLINE_CONFIG_DIR_FIELD%"',
        '--data-urlencode "env=%AGENT_LOFT_AGENT_HOOK_ENV%"',
        '--data-urlencode "version=%AGENT_LOFT_AGENT_HOOK_VERSION%"',
        '--data-urlencode "payload@%AGENT_LOFT_STATUSLINE_PAYLOAD_FILE%"',
        '>nul 2>&1'
      ].join(' '),
      ') else (',
      [
        '  "%SystemRoot%\\System32\\curl.exe" -sS -X POST',
        `"http://127.0.0.1:%AGENT_LOFT_AGENT_HOOK_PORT%${CLAUDE_STATUSLINE_PATHNAME}"`,
        '--connect-timeout 0.5 --max-time 1.5 --noproxy "127.0.0.1"',
        '-H "Content-Type: application/x-www-form-urlencoded"',
        '-H "X-Orca-Agent-Hook-Token: %AGENT_LOFT_AGENT_HOOK_TOKEN%"',
        '--data-urlencode "paneKey=%AGENT_LOFT_PANE_KEY%"',
        '--data-urlencode "%AGENT_LOFT_STATUSLINE_CONFIG_DIR_FIELD%"',
        '--data-urlencode "env=%AGENT_LOFT_AGENT_HOOK_ENV%"',
        '--data-urlencode "version=%AGENT_LOFT_AGENT_HOOK_VERSION%"',
        '--data-urlencode "payload@%AGENT_LOFT_STATUSLINE_PAYLOAD_FILE%"',
        '>nul 2>&1'
      ].join(' '),
      ')',
      `:${STATUSLINE_CLEANUP_LABEL}`,
      'del "%AGENT_LOFT_STATUSLINE_PAYLOAD_FILE%" >nul 2>nul',
      'exit /b 0',
      ''
    ].join('\r\n')
  }

  return [
    '#!/bin/sh',
    // Builtin capture avoids per-tick cat spawns.
    'payload=',
    'while IFS= read -r loft_statusline_line || [ -n "$loft_statusline_line" ]; do',
    '  payload="${payload}${loft_statusline_line}\n"',
    'done',
    'payload=${payload%?}',
    'if [ -z "$payload" ]; then',
    '  exit 0',
    'fi',
    ...buildPosixClaudeBackgroundJobGuardLines(),
    // Non-subscriber payloads lack rate_limits; avoid spawning curl for them.
    'case "$payload" in',
    '  *\'"rate_limits"\'*) ;;',
    '  *) exit 0 ;;',
    'esac',
    'if [ -n "$AGENT_LOFT_AGENT_HOOK_ENDPOINT" ] && [ -r "$AGENT_LOFT_AGENT_HOOK_ENDPOINT" ]; then',
    '  . "$AGENT_LOFT_AGENT_HOOK_ENDPOINT" 2>/dev/null || :',
    'fi',
    'if [ -z "$AGENT_LOFT_AGENT_HOOK_PORT" ] || [ -z "$AGENT_LOFT_AGENT_HOOK_TOKEN" ] || [ -z "$AGENT_LOFT_PANE_KEY" ]; then',
    '  exit 0',
    'fi',
    // The stable leaf UUID excludes path-unsafe and overlong tab IDs.
    'loft_statusline_pane_id=${AGENT_LOFT_PANE_KEY##*:}',
    // Legacy numeric leaf IDs were tab-local; include a safe tab ID to isolate their stamps.
    'case "$loft_statusline_pane_id" in',
    "  ''|*[!0-9]*) ;;",
    '  *)',
    '    loft_statusline_tab_id=${AGENT_LOFT_PANE_KEY%:*}',
    '    case "$loft_statusline_tab_id" in',
    "      ''|*[!A-Za-z0-9._-]*) ;;",
    '      *) loft_statusline_pane_id="${loft_statusline_tab_id}_${loft_statusline_pane_id}" ;;',
    '    esac',
    '    ;;',
    'esac',
    'loft_statusline_stamp="${TMPDIR:-/tmp}/loft-claude-statusline-last-${loft_statusline_pane_id}"',
    // Use the payload clock to avoid per-tick date spawns; fall back if the schema changes.
    'loft_statusline_now=',
    'case "$payload" in',
    '  *\'"total_duration_ms"\'*)',
    '    loft_statusline_duration=${payload#*\'"total_duration_ms"\'}',
    '    loft_statusline_duration=${loft_statusline_duration#*:}',
    '    loft_statusline_duration=${loft_statusline_duration#"${loft_statusline_duration%%[![:space:]]*}"}',
    '    loft_statusline_duration=${loft_statusline_duration%%[!0-9]*}',
    '    case "$loft_statusline_duration" in',
    '      0|[1-9]|[1-9][0-9]*)',
    '        if [ "${#loft_statusline_duration}" -le 15 ]; then',
    '          loft_statusline_now=$((loft_statusline_duration / 1000))',
    '        fi',
    '        ;;',
    '    esac',
    '    ;;',
    'esac',
    'if [ -z "$loft_statusline_now" ]; then',
    '  loft_statusline_now=$(date +%s 2>/dev/null) || loft_statusline_now=',
    'fi',
    // Canonical decimals avoid fatal dash octal errors (008); malformed stamps must fail open.
    'case "$loft_statusline_now" in 0|[1-9]|[1-9][0-9]*) ;; *) loft_statusline_now= ;; esac',
    'if [ -n "$loft_statusline_now" ] && [ -f "$loft_statusline_stamp" ]; then',
    '  loft_statusline_last=',
    '  IFS= read -r loft_statusline_last <"$loft_statusline_stamp" 2>/dev/null || :',
    '  case "$loft_statusline_last" in 0|[1-9]|[1-9][0-9]*) ;; *) loft_statusline_last= ;; esac',
    '  if [ "${#loft_statusline_last}" -gt 15 ]; then loft_statusline_last=; fi',
    '  if [ -n "$loft_statusline_last" ]; then',
    '    loft_statusline_elapsed=$((loft_statusline_now - loft_statusline_last))',
    `    if [ "$loft_statusline_elapsed" -ge 0 ] && [ "$loft_statusline_elapsed" -lt ${CLAUDE_STATUSLINE_MIN_POST_INTERVAL_SECONDS} ]; then`,
    '      exit 0',
    '    fi',
    '  fi',
    'fi',
    'if [ -n "$loft_statusline_now" ]; then',
    '  printf \'%s\' "$loft_statusline_now" >"$loft_statusline_stamp" 2>/dev/null || :',
    'fi',
    ...buildPosixFormHookPostCommand({
      pathname: CLAUDE_STATUSLINE_PATHNAME,
      dataUrlencodeFields: [
        'paneKey=${AGENT_LOFT_PANE_KEY}',
        'configDir=${CLAUDE_CONFIG_DIR}',
        'env=${AGENT_LOFT_AGENT_HOOK_ENV}',
        'version=${AGENT_LOFT_AGENT_HOOK_VERSION}'
      ],
      suffix: ' >/dev/null 2>&1 || true'
    }),
    'exit 0',
    ''
  ].join('\n')
}
