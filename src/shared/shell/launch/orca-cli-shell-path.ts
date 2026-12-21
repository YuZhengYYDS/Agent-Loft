// Login profiles can rebuild PATH; re-add Agent Loft's CLI first and Agent Loft's own agent copies last.
export const LOFT_CLI_POSIX_PATH_RESTORE = `if [ -n "\${AGENT_LOFT_CLI_BIN_DIR:-}" ]; then
  case "\${PATH:-}" in
    "$AGENT_LOFT_CLI_BIN_DIR"|"$AGENT_LOFT_CLI_BIN_DIR":*) ;;
    *) export PATH="$AGENT_LOFT_CLI_BIN_DIR\${PATH:+:$PATH}" ;;
  esac
fi
if [ -n "\${AGENT_LOFT_MANAGED_AGENT_PATH:-}" ]; then
  case ":\${PATH:-}:" in
    *":$AGENT_LOFT_MANAGED_AGENT_PATH:"*) ;;
    *) export PATH="\${PATH:+$PATH:}$AGENT_LOFT_MANAGED_AGENT_PATH" ;;
  esac
fi`

// Fish equivalent of LOFT_CLI_POSIX_PATH_RESTORE; never uses bare fish_add_path (which mutates universal $fish_user_paths).
export const LOFT_CLI_FISH_PATH_RESTORE = `if set -q AGENT_LOFT_CLI_BIN_DIR; and test -n "$AGENT_LOFT_CLI_BIN_DIR"
  if not set -q PATH[1]; or test "x$PATH[1]" != "x$AGENT_LOFT_CLI_BIN_DIR"
    set -l _orca_path_rest
    for _orca_path_entry in $PATH
      if test "x$_orca_path_entry" != "x$AGENT_LOFT_CLI_BIN_DIR"
        set -a _orca_path_rest "$_orca_path_entry"
      end
    end
    set -gx PATH "$AGENT_LOFT_CLI_BIN_DIR" $_orca_path_rest
  end
end
if set -q AGENT_LOFT_MANAGED_AGENT_PATH
  for _orca_agent_dir in $AGENT_LOFT_MANAGED_AGENT_PATH
    if test -n "$_orca_agent_dir"; and not contains -- "$_orca_agent_dir" $PATH
      set -gx PATH $PATH "$_orca_agent_dir"
    end
  end
end`
