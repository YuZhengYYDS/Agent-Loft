export const LOFT_INHERITED_TMUX_ENV = 'AGENT_LOFT_INHERITED_TMUX'

/** Names the tmux pane Agent Loft itself runs in, so hooks don't take it for a tmux started in the pane. */
export function stampInheritedTmuxEnv(
  env: Record<string, string | undefined>,
  explicitEnv: Record<string, string> | undefined
): void {
  delete env.AGENT_LOFT_INHERITED_TMUX
  delete env[LOFT_INHERITED_TMUX_ENV]
  const { TMUX: tmux, TMUX_PANE: pane } = env
  if (!tmux || !pane || explicitEnv?.TMUX !== undefined || explicitEnv?.TMUX_PANE !== undefined) {
    return
  }
  // Same "<pane> <socket>" shape the hook scripts report: TMUX minus its ",pid,session" tail.
  env.AGENT_LOFT_INHERITED_TMUX = env[LOFT_INHERITED_TMUX_ENV] =
    `${pane} ${tmux.replace(/,[^,]*,[^,]*$/, '')}`
}
