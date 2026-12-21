import { LEGACY_HOOK_AGENT_PID_ENV } from '../../../../shared/legacy/orca-persisted-names'

/** Capture before Agent Loft inserts its managed-script shell. */
export const HOOK_PARENT_CAPTURE =
  'AGENT_LOFT_HOOK_AGENT_PID="${PPID:-}"; export AGENT_LOFT_HOOK_AGENT_PID; '

const DARWIN_PS_CAPTURE = [
  '    loft_agent_cmdline=$(exec /bin/ps -p "$loft_agent_pid" -o ppid=,args= 2>/dev/null)',
  '    loft_agent_cmdline=${loft_agent_cmdline#"${loft_agent_cmdline%%[! ]*}"}',
  '    loft_agent_ppid=${loft_agent_cmdline%% *}',
  '    loft_agent_cmdline=${loft_agent_cmdline#* }',
  '    loft_agent_cmdline=${loft_agent_cmdline#"${loft_agent_cmdline%%[! ]*}"}',
  // Match the shell on argv[0] only: an agent's prompt in its args can quote this wrapper.
  '    case "${loft_agent_cmdline%% *}" in sh|*/sh|dash|*/dash|bash|*/bash|zsh|*/zsh)',
  `      case "$loft_agent_cmdline" in *AGENT_LOFT_HOOK_AGENT_PID=*|*${LEGACY_HOOK_AGENT_PID_ENV}=*)`,
  '        case "$loft_agent_ppid" in ""|0|1|*[!0-9]*) ;; *) loft_agent_pid=$loft_agent_ppid ;; esac ;; esac ;; esac',
  // Match the host probe's timezone when comparing local-time lstart strings.
  '    loft_agent_start=$(TZ=UTC0 LC_ALL=C exec /bin/ps -p "$loft_agent_pid" -o lstart= 2>/dev/null)',
  '    loft_agent_start=${loft_agent_start#"${loft_agent_start%%[! ]*}"}',
  '    loft_agent_start=${loft_agent_start%"${loft_agent_start##*[! ]}"}',
  '    [ -z "$loft_agent_start" ] || loft_agent_process="{\\"pid\\":$loft_agent_pid,\\"platform\\":\\"darwin\\",\\"startTime\\":\\"$loft_agent_start\\"}"'
]

/** Linux reads /proc; macOS needs ps. With `reuseOnToolEvents`, a tool event (`loft_hook_tool_event`, set by
 *  the hook script) takes the pane's last ps answer for the same PID and launch; every other event asks ps
 *  again (Claude sends SessionStart first and Antigravity sends PreInvocation first), so a reused PID never
 *  inherits an old answer. Needs `buildPosixHookMetadataCacheLines` first. */
export function buildHookProcessCapture(
  options: { reuseOnToolEvents?: boolean; createCacheFile?: boolean } = {}
): string[] {
  const writeGuard = options.createCacheFile
    ? '[ -z "$loft_agent_cache" ] || { [ ! -f "$loft_agent_cache" ] && [ -z "$loft_agent_record" ]; }'
    : '[ ! -f "$loft_agent_cache" ]'
  const darwin = options.reuseOnToolEvents
    ? [
        '    loft_agent_cache= loft_agent_cached= loft_agent_header= loft_agent_key="$loft_agent_pid ${#AGENT_LOFT_AGENT_LAUNCH_TOKEN}:${AGENT_LOFT_AGENT_LAUNCH_TOKEN:-}"',
        // The pane's header cache file holds the record as its second line.
        '    if loft_hook_cache_file; then',
        '      loft_agent_cache=$loft_hook_cache_path',
        '      loft_hook_cache_read',
        '      loft_agent_header=$loft_hook_cache_line loft_agent_cached=$loft_hook_cache_agent',
        '    fi',
        `    case "\${loft_hook_tool_event:-}:$loft_agent_cached" in "1:$loft_agent_key {\\"pid\\":$loft_agent_pid,\\"platform\\":\\"darwin\\",\\"startTime\\":\\""?*'"}') loft_agent_process=\${loft_agent_cached#"$loft_agent_key "} ;; esac`,
        '    if [ -z "$loft_agent_process" ]; then',
        ...DARWIN_PS_CAPTURE.map((line) => `  ${line}`),
        // Only the hook's own caller (an unwrapped shell's PID is new on every run), and never over another
        // live agent sharing the pane, which would evict it on every switch.
        '      loft_agent_owner=${loft_agent_cached%% *}',
        '      case "$loft_agent_owner" in ""|*[!0-9]*|"$loft_agent_pid") ;; *) ! kill -0 "$loft_agent_owner" 2>/dev/null || loft_agent_cache= ;; esac',
        // A failed ps empties the record, so a later tool event can't reuse another process's answer.
        '      loft_agent_record=${loft_agent_process:+"$loft_agent_key $loft_agent_process"}',
        `      ${writeGuard} || [ "$loft_agent_pid" != "\${AGENT_LOFT_HOOK_AGENT_PID:-}" ] || [ "$loft_agent_cached" = "$loft_agent_record" ] || loft_hook_cache_write "$loft_agent_cache" "$loft_agent_header" "$loft_agent_record"`,
        '    fi'
      ]
    : DARWIN_PS_CAPTURE
  return [
    `loft_agent_process= loft_agent_pid="\${AGENT_LOFT_HOOK_AGENT_PID:-\${${LEGACY_HOOK_AGENT_PID_ENV}:-}}"`,
    // Field 2 after the command name is ppid; field 20 is the start time in clock ticks since boot.
    'loft_agent_stat_fields() { loft_agent_ppid=${2-}; loft_agent_start=${20-}; }',
    '[ -z "${AGENT_LOFT_PANE_KEY:-}" ] || case "$loft_agent_pid" in ""|*[!0-9]*) ;; *)',
    '  if [ -r "/proc/$loft_agent_pid/stat" ]; then',
    '    loft_agent_stat= loft_agent_line= loft_agent_boot= loft_agent_start= loft_agent_ppid= loft_agent_cmdline=',
    // Read to EOF: a command name may contain a newline, and the strip below takes the last ") ".
    '    while IFS= read -r loft_agent_line || [ -n "$loft_agent_line" ]; do loft_agent_stat="$loft_agent_stat$loft_agent_line "; loft_agent_line=; done 2>/dev/null < "/proc/$loft_agent_pid/stat"',
    '    loft_agent_stat_fields ${loft_agent_stat##*) }',
    // agy runs hooks via `sh -c`; a shell that forks for it leaves $PPID on that short-lived wrapper.
    '    case "${loft_agent_stat%%) *}" in *" (sh"|*" (dash"|*" (bash"|*" (zsh")',
    '      while IFS= read -r loft_agent_line || [ -n "$loft_agent_line" ]; do loft_agent_cmdline="$loft_agent_cmdline$loft_agent_line "; loft_agent_line=; done 2>/dev/null < "/proc/$loft_agent_pid/cmdline"',
    `      case "$loft_agent_cmdline" in *AGENT_LOFT_HOOK_AGENT_PID=*|*${LEGACY_HOOK_AGENT_PID_ENV}=*)`,
    '        case "$loft_agent_ppid" in ""|0|1|*[!0-9]*) ;; *)',
    '          if [ -r "/proc/$loft_agent_ppid/stat" ]; then',
    '            loft_agent_pid=$loft_agent_ppid loft_agent_stat= loft_agent_line= loft_agent_start=',
    '            while IFS= read -r loft_agent_line || [ -n "$loft_agent_line" ]; do loft_agent_stat="$loft_agent_stat$loft_agent_line "; loft_agent_line=; done 2>/dev/null < "/proc/$loft_agent_pid/stat"',
    '            loft_agent_stat_fields ${loft_agent_stat##*) }',
    '          fi ;; esac ;; esac ;; esac',
    '    IFS= read -r loft_agent_boot 2>/dev/null < /proc/sys/kernel/random/boot_id',
    '    case "$loft_agent_start" in ""|*[!0-9]*) ;; *)',
    '      [ -z "$loft_agent_boot" ] || loft_agent_process="{\\"pid\\":$loft_agent_pid,\\"platform\\":\\"linux\\",\\"startTime\\":\\"$loft_agent_boot:$loft_agent_start\\"}" ;; esac',
    // Bash sets OSTYPE on macOS; other shells still ask uname.
    '  elif case "${OSTYPE-}" in darwin*) ;; *) [ "$(uname -s 2>/dev/null)" = Darwin ] ;; esac; then',
    ...darwin,
    '  fi ;;',
    'esac',
    ...buildHookTmuxPaneCapture()
  ]
}

/** A tmux pane's own server, socket and pane id: a hook from inside tmux names a conversation its
 *  server, not the Agent Loft pane, keeps alive; also a lookup hint for the host's attachment check. */
export function buildHookTmuxPaneCapture(): string[] {
  return [
    'loft_tmux_pane=',
    'case "${TMUX_PANE:-}" in %[0-9]*) [ -z "${TMUX:-}" ] || loft_tmux_pane="$TMUX_PANE ${TMUX%,*,*}" ;; esac',
    '[ "$loft_tmux_pane" != "${AGENT_LOFT_INHERITED_TMUX:-}" ] || loft_tmux_pane='
  ]
}
