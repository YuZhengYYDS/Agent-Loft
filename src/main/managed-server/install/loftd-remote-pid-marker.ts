// A slot's PID marker can be empty or garbled after a crash; these shell pieces write it safely and judge it fail-closed (#51014).

/** Shell that records `value` at `path` via temp file and rename, so an interrupted write leaves no empty marker. */
export function writeLoftdPidAtomicallyCommand(value: string, path: string): string {
  return `echo ${value} > "${path}.tmp" && mv -f "${path}.tmp" "${path}"`
}

/** Defines `loftd_slot_busy L S [B]` (0 another process's argv names an entry, 1 none, 2 unprovable) and `loftd_unnamed`. */
export function posixSlotProcessScanShellFunction(): string {
  // The glob expands before this shell forks a reader, so only $$ and $PPID can be the probe.
  // A listed process whose argv cannot be read may run the slot, so it is unprovable, not absent.
  const viaProc =
    'for loftd_sp in /proc/[0-9]*; do loftd_sp=${loftd_sp#/proc/}; ' +
    '{ [ "$loftd_sp" = "$$" ] || [ "$loftd_sp" = "$PPID" ]; } && continue; ' +
    'loftd_sa=$(tr "\\000" " " 2>/dev/null < "/proc/$loftd_sp/cmdline") || ' +
    '{ [ -e "/proc/$loftd_sp" ] && return 2; continue; }; ' +
    'case "$loftd_sa" in *"$1"* | *"$2"*) return 0;; esac; ' +
    // Standalone Bun slots also run BUN_BE_BUN children (detached PTY daemon, CLI); match the server flag.
    'if [ -n "$3" ]; then case "$loftd_sa" in *"$3 --json"*) return 0;; esac; fi; done; return 1;'
  // A subshell that has not exec'd ps yet carries this shell's argv, so skip this shell's children.
  // The match is printed, not exited on, so no shell's last-pipeline-stage semantics matter.
  const viaPs =
    'loftd_sl=$(ps -A -ww -o pid= -o ppid= -o args= 2>/dev/null) && [ -n "$loftd_sl" ] || return 2; ' +
    'loftd_sm=$(printf "%s\\n" "$loftd_sl" | while read -r loftd_sp loftd_spp loftd_sa; do ' +
    '{ [ "$loftd_sp" = "$$" ] || [ "$loftd_sp" = "$PPID" ] || [ "$loftd_spp" = "$$" ]; } && continue; ' +
    // The leading "(" keeps older bash parsers from closing $( at the pattern's ")".
    'case "$loftd_sa" in (*"$1"* | *"$2"*) echo busy; break;; esac; ' +
    'if [ -n "$3" ]; then case "$loftd_sa" in (*"$3 --json"*) echo busy; break;; esac; fi; done); ' +
    '[ -n "$loftd_sm" ] && return 0; return 1;'
  return (
    `loftd_slot_busy() { if [ -r /proc/self/cmdline ]; then ${viaProc} fi; ${viaPs} }; ` +
    // A marker naming no PID is stale only when no process runs this slot.
    // A 1.7.x slot's processes name its orcad.js entries.
    'loftd_unnamed() { loftd_slot_busy "$loftd_launcher" "$loftd_server" "$loftd_standalone"; ' +
    'loftd_sr=$?; [ "$loftd_sr" = 1 ] && { loftd_slot_busy "$loftd_legacy_launcher" "$loftd_legacy_server"; loftd_sr=$?; }; ' +
    'case $loftd_sr in 1) echo DEAD;; *) echo UNKNOWN;; esac; };'
  )
}
