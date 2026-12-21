import type { AgentHookSource } from '../../../../shared/agent-hook-listener/transport/agent-hook-relay'
import { LOFT_HOOK_RAW_JSON_TRANSPORT } from '../../../../shared/agent-hook-listener/configuration/agent-hook-types'
import { AGENT_HOOK_METADATA_CACHE_DIR } from '../../../../shared/agent-hook-listener/transport/agent-hook-spool'
import {
  escapeCurlConfigValueLines,
  posixCurlCommand,
  resolveCurlFdLine,
  resolveEndpointCurlConfigLines
} from './posix-hook-curl-config'

export {
  buildPosixFormHookPostCommand,
  posixCurlCommand,
  type PosixFormHookPostOptions
} from './posix-hook-curl-config'

const PACK_HOOK_METADATA = `printf '%s\\037%s\\037%s\\037%s\\037%s\\037%s' "$AGENT_LOFT_PANE_KEY" "$AGENT_LOFT_TAB_ID" "$AGENT_LOFT_AGENT_LAUNCH_TOKEN" "$AGENT_LOFT_WORKTREE_ID" "$AGENT_LOFT_AGENT_HOOK_ENV" "$AGENT_LOFT_AGENT_HOOK_VERSION" | base64 | tr -d '\\n'`

/** Defines the pane's file in the endpoint's metadata cache: `loft_hook_cache_file` names it,
 *  `loft_hook_cache_read` reads its two lines (packed header, agent process) and `loft_hook_cache_write`
 *  replaces it; and `loft_hook_pack_metadata`, which reuses the packed header and sibling `.curl` config
 *  while every input matches. */
export function buildPosixHookMetadataCacheLines(): string[] {
  return [
    'loft_hook_cache_file() {',
    '  loft_hook_cache_path=',
    // A stale variable must not create state for an absent Agent Loft installation.
    '  [ -r "${AGENT_LOFT_AGENT_HOOK_ENDPOINT:-}" ] || return 1',
    '  loft_hook_cache_id=$AGENT_LOFT_PANE_KEY',
    // Name it like the spool file, which may sit on a Windows drive under WSL.
    '  while :; do case "$loft_hook_cache_id" in *[/:]*) loft_hook_cache_id="${loft_hook_cache_id%%[/:]*}_${loft_hook_cache_id#*[/:]}" ;; *) break ;; esac; done',
    `  loft_hook_cache_path="\${AGENT_LOFT_AGENT_HOOK_ENDPOINT%/*}/${AGENT_HOOK_METADATA_CACHE_DIR}/pane-$loft_hook_cache_id"`,
    '}',
    // Older scripts read only the first line, and rewrite the file without the second.
    'loft_hook_cache_read() {',
    '  loft_hook_cache_line= loft_hook_cache_agent=',
    '  [ -r "$loft_hook_cache_path" ] || return 0',
    '  { IFS= read -r loft_hook_cache_line; IFS= read -r loft_hook_cache_agent; } 2>/dev/null < "$loft_hook_cache_path"',
    '}',
    'loft_hook_cache_write() {',
    '  [ -d "${1%/*}" ] || mkdir -m 700 "${1%/*}" 2>/dev/null || return 0',
    '  umask 077',
    // Rename so a concurrent event never reads half a line; a failed write must not leave the old lines.
    // `true`, not `:`: a failed redirect on a special builtin exits a POSIX shell.
    `  printf '%s\\n' "$2" \${3:+"$3"} 2>/dev/null > "$1.$$" && mv -f "$1.$$" "$1" 2>/dev/null || { true 2>/dev/null > "$1"; [ ! -e "$1.$$" ] || rm -f "$1.$$" 2>/dev/null; }`,
    '}',
    'loft_hook_meta_curl_write() {',
    '  [ -d "${1%/*}" ] || mkdir -m 700 "${1%/*}" 2>/dev/null || return 1',
    '  umask 077',
    // Keep packed metadata (which embeds launchToken) in an owner-only curl config off argv.
    `  printf 'header = "X-Orca-Agent-Hook-Meta: %s"\\n' "$2" 2>/dev/null > "$1.curl.$$" && mv -f "$1.curl.$$" "$1.curl" 2>/dev/null || { rm -f "$1.curl" "$1.curl.$$" 2>/dev/null; return 1; }`,
    '}',
    'loft_hook_pack_metadata() {',
    // Length prefixes keep different inputs from forming the same key.
    '  loft_hook_meta_key="${#AGENT_LOFT_PANE_KEY}:$AGENT_LOFT_PANE_KEY ${#AGENT_LOFT_TAB_ID}:$AGENT_LOFT_TAB_ID ${#AGENT_LOFT_AGENT_LAUNCH_TOKEN}:$AGENT_LOFT_AGENT_LAUNCH_TOKEN ${#AGENT_LOFT_WORKTREE_ID}:$AGENT_LOFT_WORKTREE_ID ${#AGENT_LOFT_AGENT_HOOK_ENV}:$AGENT_LOFT_AGENT_HOOK_ENV ${#AGENT_LOFT_AGENT_HOOK_VERSION}:$AGENT_LOFT_AGENT_HOOK_VERSION"',
    '  loft_hook_meta_file= loft_hook_meta_curl= loft_hook_cache_agent=',
    '  if loft_hook_cache_file; then',
    '    loft_hook_meta_file=$loft_hook_cache_path',
    '    loft_hook_cache_read',
    '    loft_hook_metadata=${loft_hook_cache_line%% *}',
    '    if [ -n "$loft_hook_metadata" ] && [ "${loft_hook_cache_line#* }" = "$loft_hook_meta_key" ]; then',
    '      loft_hook_meta_curl_line=',
    '      [ ! -r "$loft_hook_meta_file.curl" ] || { IFS= read -r loft_hook_meta_curl_line; } 2>/dev/null < "$loft_hook_meta_file.curl"',
    '      if [ "$loft_hook_meta_curl_line" = "header = \\"X-Orca-Agent-Hook-Meta: $loft_hook_metadata\\"" ] || loft_hook_meta_curl_write "$loft_hook_meta_file" "$loft_hook_metadata"; then',
    '        loft_hook_meta_curl="$loft_hook_meta_file.curl"',
    '      fi',
    '      return 0',
    '    fi',
    '  fi',
    `  loft_hook_metadata=$(${PACK_HOOK_METADATA}) && [ -n "$loft_hook_metadata" ] || return 1`,
    '  if [ -n "$loft_hook_meta_file" ]; then',
    // Write .curl before the cache key so a concurrent hit on the new key never observes an older .curl.
    '    if loft_hook_meta_curl_write "$loft_hook_meta_file" "$loft_hook_metadata"; then',
    '      loft_hook_meta_curl="$loft_hook_meta_file.curl"',
    '    fi',
    '    loft_hook_cache_write "$loft_hook_meta_file" "$loft_hook_metadata $loft_hook_meta_key" "$loft_hook_cache_agent"',
    '  fi',
    '  return 0',
    '}'
  ]
}

type PosixAgentHookPostOptions = {
  curlCommand?: string
  indent?: string
  decisionHeaderVar?: string
  /** Take the header from `buildPosixHookMetadataCacheLines` instead of packing it every event. */
  cachedMetadata?: boolean
  /** Convert -K config paths via wslpath when curlCommand may resolve to Windows curl.exe under WSL. */
  windowsCurlFallback?: boolean
}

export function buildPosixAgentHookPostCommand(
  source: AgentHookSource,
  options: PosixAgentHookPostOptions = {}
): string[] {
  const rawCurlCommand = options.curlCommand ?? 'curl'
  const curlCommand = posixCurlCommand(rawCurlCommand)
  const indent = options.indent ?? '  '
  // Only Claude's and Codex's scripts capture this; the host checks the attachment before trusting it.
  const tmux = source === 'claude' || source === 'codex'
  // Names the decision format the script prints; absent, Agent Loft never waits on plugins.
  const decisionLine = options.decisionHeaderVar
    ? `-H "X-Orca-Hook-Decision: \${${options.decisionHeaderVar}:-}" \\`
    : null
  const url = `"http://127.0.0.1:\${AGENT_LOFT_AGENT_HOOK_PORT}/hook/${source}"`
  const packMetadata = options.cachedMetadata
    ? ['  loft_hook_pack_metadata && {']
    : [`  loft_hook_metadata=$(${PACK_HOOK_METADATA}) &&`, '  [ -n "$loft_hook_metadata" ] && {']

  const rawJsonInvoke = (
    cfgFlags: readonly string[],
    lineIndent: string,
    prefix = '',
    suffix = ''
  ): string[] => [
    `${lineIndent}${prefix}printf '%s' "$payload" | ${curlCommand} -sS -X POST ${url} \\`,
    `${lineIndent}${indent}--connect-timeout "\${connect_timeout:-0.5}" --max-time "\${max_time:-1.5}" \\`,
    `${lineIndent}${indent}--noproxy "127.0.0.1" \\`,
    ...cfgFlags.map((flag) => `${lineIndent}${indent}${flag} \\`),
    `${lineIndent}${indent}-H "Content-Type: application/json" \\`,
    `${lineIndent}${indent}-H "X-Orca-Agent-Hook-Meta-Encoding: base64" \\`,
    `${lineIndent}${indent}-H "X-Orca-Agent-Process: \${loft_agent_process:-}" \\`,
    ...(tmux ? [`${lineIndent}${indent}-H "X-Orca-Tmux-Pane: \${loft_tmux_pane:-}" \\`] : []),
    ...(decisionLine ? [`${lineIndent}${indent}${decisionLine}`] : []),
    `${lineIndent}${indent}--data-binary @-${suffix}`
  ]

  const formInvoke = (
    cfgFlags: readonly string[],
    lineIndent: string,
    prefix = '',
    suffix = ''
  ): string[] => [
    `${lineIndent}${prefix}printf '%s' "$payload" | ${curlCommand} -sS -X POST ${url} \\`,
    `${lineIndent}${indent}--connect-timeout "\${connect_timeout:-0.5}" --max-time "\${max_time:-1.5}" \\`,
    `${lineIndent}${indent}--noproxy "127.0.0.1" \\`,
    ...cfgFlags.map((flag) => `${lineIndent}${indent}${flag} \\`),
    `${lineIndent}${indent}-H "Content-Type: application/x-www-form-urlencoded" \\`,
    ...(decisionLine ? [`${lineIndent}${indent}${decisionLine}`] : []),
    `${lineIndent}${indent}--data-urlencode "paneKey=\${AGENT_LOFT_PANE_KEY}" \\`,
    `${lineIndent}${indent}--data-urlencode "tabId=\${AGENT_LOFT_TAB_ID}" \\`,
    `${lineIndent}${indent}--data-urlencode "worktreeId=\${AGENT_LOFT_WORKTREE_ID}" \\`,
    `${lineIndent}${indent}--data-urlencode "env=\${AGENT_LOFT_AGENT_HOOK_ENV}" \\`,
    `${lineIndent}${indent}--data-urlencode "version=\${AGENT_LOFT_AGENT_HOOK_VERSION}" \\`,
    `${lineIndent}${indent}--data-urlencode "agentProcess=\${loft_agent_process:-}" \\`,
    ...(tmux ? [`${lineIndent}${indent}--data-urlencode "tmuxPane=\${loft_tmux_pane:-}" \\`] : []),
    `${lineIndent}${indent}--data-urlencode "payload@-"${suffix}`
  ]

  const rawJsonWindowsBranch = options.windowsCurlFallback
    ? [
        `    case ${rawCurlCommand} in`,
        '      (*.exe)',
        '        loft_win_tok_cfg= loft_win_meta_cfg= loft_win_tmp_cfg=',
        '        [ -z "$loft_hook_token_cfg" ] || loft_win_tok_cfg=$(wslpath -w "$loft_hook_token_cfg" 2>/dev/null || true)',
        '        [ -z "${loft_hook_meta_curl:-}" ] || [ ! -r "$loft_hook_meta_curl" ] || loft_win_meta_cfg=$(wslpath -w "$loft_hook_meta_curl" 2>/dev/null || true)',
        '        if [ -n "$loft_win_tok_cfg" ] && [ -n "$loft_win_meta_cfg" ]; then',
        ...rawJsonInvoke(['-K "$loft_win_tok_cfg"', '-K "$loft_win_meta_cfg"'], '          '),
        '        else',
        ...escapeCurlConfigValueLines(
          'loft_curl_tok',
          '"$AGENT_LOFT_AGENT_HOOK_TOKEN"',
          '          '
        ),
        '          umask 077',
        '          loft_win_tmp_cfg=$(mktemp "${TMPDIR:-/tmp}/.orca-hook-curl.XXXXXX" 2>/dev/null) &&',
        `          printf 'header = "X-Orca-Agent-Hook-Token: %s"\\nheader = "X-Orca-Agent-Hook-Meta: %s"\\n' "$loft_curl_tok" "$loft_hook_metadata" > "$loft_win_tmp_cfg" 2>/dev/null &&`,
        '          loft_win_tmp_path=$(wslpath -w "$loft_win_tmp_cfg" 2>/dev/null) &&',
        ...rawJsonInvoke(['-K "$loft_win_tmp_path"'], '          '),
        '          loft_win_rc=$?',
        '          [ -z "$loft_win_tmp_cfg" ] || rm -f "$loft_win_tmp_cfg" 2>/dev/null || :',
        '          (exit "$loft_win_rc")',
        '        fi',
        '        ;;',
        '      (*)'
      ]
    : []

  const rawJsonPosixIndent = options.windowsCurlFallback ? '        ' : '    '
  const rawJsonPosixBody = options.cachedMetadata
    ? [
        `${rawJsonPosixIndent}if [ -n "$loft_hook_token_cfg" ] && [ -n "\${loft_hook_meta_curl:-}" ] && [ -r "$loft_hook_meta_curl" ]; then`,
        ...rawJsonInvoke(
          ['-K "$loft_hook_token_cfg"', '-K "$loft_hook_meta_curl"'],
          `${rawJsonPosixIndent}  `
        ),
        `${rawJsonPosixIndent}else`,
        resolveCurlFdLine(`${rawJsonPosixIndent}  `),
        ...escapeCurlConfigValueLines(
          'loft_curl_tok',
          '"$AGENT_LOFT_AGENT_HOOK_TOKEN"',
          `${rawJsonPosixIndent}  `
        ),
        ...rawJsonInvoke(
          ['-K "$loft_curl_fd"'],
          `${rawJsonPosixIndent}  `,
          `printf 'header = "X-Orca-Agent-Hook-Token: %s"\\nheader = "X-Orca-Agent-Hook-Meta: %s"\\n' "$loft_curl_tok" "$loft_hook_metadata" | { `,
          '; } 3<&0'
        ),
        `${rawJsonPosixIndent}fi`
      ]
    : [
        resolveCurlFdLine(rawJsonPosixIndent),
        ...escapeCurlConfigValueLines(
          'loft_curl_tok',
          '"$AGENT_LOFT_AGENT_HOOK_TOKEN"',
          rawJsonPosixIndent
        ),
        ...rawJsonInvoke(
          ['-K "$loft_curl_fd"'],
          rawJsonPosixIndent,
          `printf 'header = "X-Orca-Agent-Hook-Token: %s"\\nheader = "X-Orca-Agent-Hook-Meta: %s"\\n' "$loft_curl_tok" "$loft_hook_metadata" | { `,
          '; } 3<&0'
        )
      ]

  const formWindowsBranch = options.windowsCurlFallback
    ? [
        `  case ${rawCurlCommand} in`,
        '    (*.exe)',
        ...escapeCurlConfigValueLines('loft_curl_tok', '"$AGENT_LOFT_AGENT_HOOK_TOKEN"', '      '),
        ...escapeCurlConfigValueLines(
          'loft_curl_launch',
          '"${AGENT_LOFT_AGENT_LAUNCH_TOKEN:-}"',
          '      '
        ),
        '      umask 077',
        '      loft_win_tmp_cfg=$(mktemp "${TMPDIR:-/tmp}/.orca-hook-curl.XXXXXX" 2>/dev/null) &&',
        `      printf 'header = "X-Orca-Agent-Hook-Token: %s"\\ndata-urlencode = "launchToken=%s"\\n' "$loft_curl_tok" "$loft_curl_launch" > "$loft_win_tmp_cfg" 2>/dev/null &&`,
        '      loft_win_tmp_path=$(wslpath -w "$loft_win_tmp_cfg" 2>/dev/null) &&',
        ...formInvoke(['-K "$loft_win_tmp_path"'], '      '),
        '      loft_win_rc=$?',
        '      [ -z "$loft_win_tmp_cfg" ] || rm -f "$loft_win_tmp_cfg" 2>/dev/null || :',
        '      (exit "$loft_win_rc")',
        '      ;;',
        '    (*)'
      ]
    : []

  const formPosixIndent = options.windowsCurlFallback ? '      ' : '  '
  const formPosixBody = [
    resolveCurlFdLine(formPosixIndent),
    ...escapeCurlConfigValueLines(
      'loft_curl_tok',
      '"$AGENT_LOFT_AGENT_HOOK_TOKEN"',
      formPosixIndent
    ),
    ...escapeCurlConfigValueLines(
      'loft_curl_launch',
      '"${AGENT_LOFT_AGENT_LAUNCH_TOKEN:-}"',
      formPosixIndent
    ),
    ...formInvoke(
      ['-K "$loft_curl_fd"'],
      formPosixIndent,
      `printf 'header = "X-Orca-Agent-Hook-Token: %s"\\ndata-urlencode = "launchToken=%s"\\n' "$loft_curl_tok" "$loft_curl_launch" | { `,
      '; } 3<&0'
    )
  ]

  return [
    `if [ "\${AGENT_LOFT_AGENT_HOOK_TRANSPORT:-}" = "${LOFT_HOOK_RAW_JSON_TRANSPORT}" ] && command -v base64 >/dev/null 2>&1 && command -v tr >/dev/null 2>&1; then`,
    ...packMetadata,
    ...(options.cachedMetadata || options.windowsCurlFallback
      ? resolveEndpointCurlConfigLines('    ')
      : []),
    ...rawJsonWindowsBranch,
    ...rawJsonPosixBody,
    ...(options.windowsCurlFallback ? ['        ;;', '    esac'] : []),
    '  }',
    'else',
    ...formWindowsBranch,
    ...formPosixBody,
    ...(options.windowsCurlFallback ? ['      ;;', '  esac'] : []),
    'fi'
  ]
}
