import { quotePosixShell } from '../launch/shell-argument-quoting'

export type PosixCommandPathLookupTarget =
  | { kind: 'literal'; value: string }
  | { kind: 'shell-variable'; name: string }

const SHELL_VARIABLE_NAME_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/

export type PosixCommandPathLookupOptions = {
  /** Skip Windows-mounted PATH entries during WSL search, not after the first hit: otherwise a Windows CLI masks a later guest CLI.
   * Use mount metadata, not /mnt spelling, because automount roots vary and ordinary Linux may use /mnt. */
  skipWindowsMountDirs?: boolean
  /** Test seam: the mount table read for `skipWindowsMountDirs`. */
  mountTable?: string
}

export function buildPosixCommandPathLookupScript(
  target: PosixCommandPathLookupTarget,
  options: PosixCommandPathLookupOptions = {}
): string {
  const commandAssignment = buildCommandAssignment(target)
  // Recognize drvfs/9p/virtiofs independent of mount root. Cache the table once per shell with ${x+set}, including empty results:
  // callers loop over every agent, and one awk fork each previously spent 36 probes’ 10s budget.
  // Builtins only: minimal distros ship no awk (#65477).
  const mountPrelude = options.skipWindowsMountDirs
    ? [
        `[ "\${_loft_win_mounts+set}" = set ] || { _loft_win_mounts=; while read -r _loft_mount_source _loft_mount_dir _loft_mount_type _loft_mount_rest; do case "$_loft_mount_type" in drvfs | 9p | virtiofs) _loft_win_mounts="$_loft_win_mounts $_loft_mount_dir" ;; esac; done < ${quotePosixShell(options.mountTable ?? '/proc/mounts')}; } 2>/dev/null || :`
      ]
    : []
  const skipMountComponent = options.skipWindowsMountDirs
    ? [
        '      for _loft_win_mount in $_loft_win_mounts; do',
        '        case "$_loft_lookup_component/" in',
        '          "$_loft_win_mount"/*) _loft_lookup_component= ;;',
        '        esac',
        '      done',
        '      if [ -z "$_loft_lookup_component" ]; then',
        '        [ -n "$_loft_lookup_has_more" ] || break',
        '        continue',
        '      fi'
      ]
    : []
  // Shell command resolution can be masked by aliases, functions, and builtins, so inspect PATH.
  return [
    `_loft_lookup_command=${commandAssignment}`,
    'resolved=',
    ...mountPrelude,
    'case "$_loft_lookup_command" in',
    '  */*)',
    '    case "$_loft_lookup_command" in',
    '      /*) _loft_lookup_candidate=$_loft_lookup_command ;;',
    '      *) _loft_lookup_candidate=${PWD%/}/$_loft_lookup_command ;;',
    '    esac',
    '    if [ -x "$_loft_lookup_candidate" ] && [ ! -d "$_loft_lookup_candidate" ]; then',
    '      resolved=$_loft_lookup_candidate',
    '    fi',
    '    ;;',
    '  *)',
    '    _loft_lookup_remaining=${PATH-}',
    '    while :; do',
    '      case "$_loft_lookup_remaining" in',
    '        *:*)',
    '          _loft_lookup_component=${_loft_lookup_remaining%%:*}',
    '          _loft_lookup_remaining=${_loft_lookup_remaining#*:}',
    '          _loft_lookup_has_more=1',
    '          ;;',
    '        *)',
    '          _loft_lookup_component=$_loft_lookup_remaining',
    '          _loft_lookup_has_more=',
    '          ;;',
    '      esac',
    ...skipMountComponent,
    '      [ -n "$_loft_lookup_component" ] || _loft_lookup_component=.',
    '      case "$_loft_lookup_component" in',
    '        /*) _loft_lookup_candidate=$_loft_lookup_component/$_loft_lookup_command ;;',
    '        *) _loft_lookup_candidate=${PWD%/}/$_loft_lookup_component/$_loft_lookup_command ;;',
    '      esac',
    '      if [ -x "$_loft_lookup_candidate" ] && [ ! -d "$_loft_lookup_candidate" ]; then',
    '        resolved=$_loft_lookup_candidate',
    '        break',
    '      fi',
    '      [ -n "$_loft_lookup_has_more" ] || break',
    '    done',
    '    ;;',
    'esac'
  ].join('\n')
}

function buildCommandAssignment(target: PosixCommandPathLookupTarget): string {
  if (target.kind === 'literal') {
    return quotePosixShell(target.value)
  }
  if (!SHELL_VARIABLE_NAME_PATTERN.test(target.name)) {
    throw new Error(`Invalid shell variable name: ${target.name}`)
  }
  return `\${${target.name}-}`
}
