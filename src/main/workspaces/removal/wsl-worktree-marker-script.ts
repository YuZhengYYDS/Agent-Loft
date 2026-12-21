import { quotePosixShell } from '../../../shared/shell/launch/shell-argument-quoting'
import type { RemoveLocalWorktreeMarkerOptions } from './local-worktree-filesystem'

const PARSE_LOFT_GITDIR_LINE = [
  'loft_line=$(LC_ALL=C head -n 1 ./.git)',
  'loft_line="${loft_line%"${loft_line##*[![:space:]]}"}"',
  'case "$loft_line" in [Gg][Ii][Tt][Dd][Ii][Rr]:*) loft_gitdir=${loft_line#*:}; loft_gitdir="${loft_gitdir#"${loft_gitdir%%[![:space:]]*}"}" ;; *) loft_gitdir="" ;; esac'
].join(' && ')

const VERIFY_MARKER_BATCH_AND_RM = quotePosixShell(
  [
    'loft_t=$1; loft_rm=$2; loft_mid=$3; loft_sgd=$4; shift 4;',
    '[ "$(LC_ALL=C stat -c \'%F#%d:%i\' -- "$loft_t" 2>/dev/null)" = "$loft_rm" ] || exit 4;',
    '[ "$(LC_ALL=C stat -c \'%F#%d:%i\' -- . 2>/dev/null)" = "$loft_rm" ] || exit 4;',
    "if loft_m=$(LC_ALL=C stat -c '%F#%d:%i' -- ./.git 2>&1); then",
    "case \"$loft_m\" in 'regular file#'*|'regular empty file#'*) ;; *) exit 4 ;; esac;",
    '[ "${loft_m#*#}" = "$loft_mid" ] || exit 4;',
    'loft_line=$(LC_ALL=C head -n 1 ./.git) || exit 4;',
    'loft_line="${loft_line%"${loft_line##*[![:space:]]}"}";',
    'case "$loft_line" in [Gg][Ii][Tt][Dd][Ii][Rr]:*) loft_gd=${loft_line#*:}; loft_gd="${loft_gd#"${loft_gd%%[![:space:]]*}"}" ;; *) loft_gd="" ;; esac;',
    '[ "$loft_gd" = "$loft_sgd" ] || exit 4;',
    'LC_ALL=C exec rm -rf -- "$@";',
    "else case \"$loft_m\" in *': No such file or directory'|*': Not a directory') exit 0 ;; *) printf '%s\\n' \"$loft_m\" >&2; exit 1 ;; esac; fi"
  ].join(' ')
)

const VERIFY_MARKERLESS_BATCH_AND_RM = quotePosixShell(
  [
    'loft_t=$1; loft_rm=$2; shift 2;',
    '[ "$(LC_ALL=C stat -c \'%F#%d:%i\' -- "$loft_t" 2>/dev/null)" = "$loft_rm" ] || exit 4;',
    '[ "$(LC_ALL=C stat -c \'%F#%d:%i\' -- . 2>/dev/null)" = "$loft_rm" ] || exit 4;',
    "if LC_ALL=C stat -c '%F' -- ./.git >/dev/null 2>&1; then exit 4; fi;",
    'LC_ALL=C exec rm -rf -- "$@"'
  ].join(' ')
)

// Pin the sweep to a subshell cwd verified against loft_root_meta, re-verify before each rm batch, and exit the subshell before rmdir (#16463).
export function buildWslMarkerLastScript(
  target: string,
  {
    expectedMarker,
    forbidAnyMarker = false,
    expectedRoot,
    requireMarker = false
  }: RemoveLocalWorktreeMarkerOptions
): string {
  const expectedClause = forbidAnyMarker
    ? ' || true'
    : expectedMarker !== undefined
      ? ` || [ "$loft_gitdir#$loft_marker_ino" != ${quotePosixShell(expectedMarker)} ]`
      : ''
  const expectedRootClause =
    expectedRoot !== undefined
      ? `if [ "\${loft_root_meta#*#}" != ${quotePosixShell(expectedRoot)} ]; then exit 4; fi;`
      : ''
  const markerlessBranch = requireMarker
    ? "if LC_ALL=C stat -c '%F' -- ./.git >/dev/null 2>&1; then exit 4; fi;"
    : [
        "if LC_ALL=C stat -c '%F' -- ./.git >/dev/null 2>&1; then exit 4; fi &&",
        `loft_find_status=0; LC_ALL=C find -P . -mindepth 1 -maxdepth 1 ! -name .git -exec sh -c ${VERIFY_MARKERLESS_BATCH_AND_RM} sh "$loft_target" "$loft_root_meta" {} + || loft_find_status=$?;`,
        'loft_cur_root=$(LC_ALL=C stat -c \'%F#%d:%i\' -- "$loft_target") || exit $? &&',
        'case "$loft_cur_root" in \'directory#\'*) ;; *) echo "Refusing to delete non-directory worktree path" >&2; exit 3 ;; esac &&',
        'if [ "$loft_cur_root" != "$loft_root_meta" ]; then exit 4; fi &&',
        "if loft_after=$(LC_ALL=C stat -c '%F' -- ./.git 2>&1); then exit 4;",
        'else case "$loft_after" in *\': No such file or directory\'|*\': Not a directory\') if [ "$loft_find_status" -ne 0 ]; then exit "$loft_find_status"; fi ;; *) printf \'%s\\n\' "$loft_after" >&2; exit 1 ;; esac; fi;'
      ].join(' ')
  return [
    `loft_target=${target};`,
    'loft_root_meta=$(LC_ALL=C stat -c \'%F#%d:%i\' -- "$loft_target") || exit $?;',
    'case "$loft_root_meta" in \'directory#\'*) ;; *) echo "Refusing to delete non-directory worktree path" >&2; exit 3 ;; esac;',
    expectedRootClause,
    '( cd -P -- "$loft_target" || exit $?;',
    "loft_pwd_meta=$(LC_ALL=C stat -c '%F#%d:%i' -- .) || exit $?;",
    'if [ "$loft_pwd_meta" != "$loft_root_meta" ]; then exit 4; fi;',
    "if loft_meta=$(LC_ALL=C stat -c '%F#%d:%i#%i' -- ./.git 2>&1); then loft_has_git=1;",
    "else case \"$loft_meta\" in *': No such file or directory'|*': Not a directory') loft_has_git=0 ;; *) printf '%s\\n' \"$loft_meta\" >&2; exit 1 ;; esac; fi;",
    'if [ "$loft_has_git" = 1 ]; then',
    "case \"$loft_meta\" in 'regular file#'*|'regular empty file#'*) ;; *) exit 4 ;; esac &&",
    'loft_rest=${loft_meta#*#} && loft_marker_id=${loft_rest%#*} && loft_marker_ino=${loft_rest#*#} &&',
    `${PARSE_LOFT_GITDIR_LINE} &&`,
    `if [ -z "$loft_gitdir" ]${expectedClause}; then exit 4; fi &&`,
    'loft_saved_gitdir=$loft_gitdir &&',
    `loft_find_status=0; if [ -n "$(LC_ALL=C find -P . -mindepth 1 -maxdepth 1 -name .git -print)" ]; then LC_ALL=C find -P . -mindepth 1 -maxdepth 1 ! -name .git -exec sh -c ${VERIFY_MARKER_BATCH_AND_RM} sh "$loft_target" "$loft_root_meta" "$loft_marker_id" "$loft_saved_gitdir" {} + || loft_find_status=$?; else LC_ALL=C find -P . -mindepth 1 -maxdepth 1 \\( ! -iname .git -o ! -samefile ./.git \\) -exec sh -c ${VERIFY_MARKER_BATCH_AND_RM} sh "$loft_target" "$loft_root_meta" "$loft_marker_id" "$loft_saved_gitdir" {} + || loft_find_status=$?; fi;`,
    'loft_cur_root=$(LC_ALL=C stat -c \'%F#%d:%i\' -- "$loft_target") || exit $? &&',
    'case "$loft_cur_root" in \'directory#\'*) ;; *) echo "Refusing to delete non-directory worktree path" >&2; exit 3 ;; esac &&',
    'if [ "$loft_cur_root" != "$loft_root_meta" ]; then exit 4; fi &&',
    "if loft_after=$(LC_ALL=C stat -c '%F#%d:%i' -- ./.git 2>&1); then",
    "case \"$loft_after\" in 'regular file#'*|'regular empty file#'*) ;; *) exit 4 ;; esac &&",
    'if [ "${loft_after#*#}" != "$loft_marker_id" ]; then exit 4; fi &&',
    `${PARSE_LOFT_GITDIR_LINE} &&`,
    'if [ "$loft_gitdir" != "$loft_saved_gitdir" ]; then exit 4; fi &&',
    'if [ "$loft_find_status" -ne 0 ]; then exit "$loft_find_status"; fi &&',
    'LC_ALL=C rm -f -- ./.git;',
    'else case "$loft_after" in *\': No such file or directory\'|*\': Not a directory\') if [ "$loft_find_status" -ne 0 ]; then exit "$loft_find_status"; fi ;; *) printf \'%s\\n\' "$loft_after" >&2; exit 1 ;; esac; fi;',
    'else',
    markerlessBranch,
    'fi ) || exit $?;',
    'loft_cur_root=$(LC_ALL=C stat -c \'%F#%d:%i\' -- "$loft_target") || exit $?;',
    'case "$loft_cur_root" in \'directory#\'*) ;; *) echo "Refusing to delete non-directory worktree path" >&2; exit 3 ;; esac;',
    'if [ "$loft_cur_root" != "$loft_root_meta" ]; then exit 4; fi;',
    'if ! LC_ALL=C rmdir -- "$loft_target"; then',
    'if LC_ALL=C stat -c \'%F\' -- "$loft_target/.git" >/dev/null 2>&1; then exit 4; fi;',
    'loft_after_root=$(LC_ALL=C stat -c \'%F#%d:%i\' -- "$loft_target" 2>/dev/null || true);',
    'if [ -n "$loft_after_root" ] && [ "$loft_after_root" != "$loft_root_meta" ]; then exit 4; fi;',
    'if [ -n "$(LC_ALL=C ls -A -- "$loft_target" 2>/dev/null)" ]; then exit 5; fi;',
    'exit 1;',
    'fi'
  ]
    .filter(Boolean)
    .join(' ')
}
