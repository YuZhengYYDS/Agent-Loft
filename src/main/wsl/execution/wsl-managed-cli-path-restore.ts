/** Leads PATH with the managed WSL CLI after startup files ran; an unusable CLI only warns. */
export const WSL_MANAGED_CLI_PATH_RESTORE = `__orca_wsl_cli_dir="\${AGENT_LOFT_WSL_CLI_DIR:-\${ORCA_WSL_CLI_DIR:-}}"
__orca_wsl_cli="$__orca_wsl_cli_dir/\${AGENT_LOFT_CLI_COMMAND:-\${ORCA_CLI_COMMAND:-}}"
if [ -n "$__orca_wsl_cli_dir" ]; then
  if [ -x "$__orca_wsl_cli" ]; then
    export PATH="$__orca_wsl_cli_dir\${PATH:+:$PATH}"
  else
    printf 'Agent Loft CLI unavailable: cannot run %s. Check WSL Windows-drive mount options.\\n' "$__orca_wsl_cli" >&2
  fi
fi
unset __orca_wsl_cli_dir __orca_wsl_cli`
