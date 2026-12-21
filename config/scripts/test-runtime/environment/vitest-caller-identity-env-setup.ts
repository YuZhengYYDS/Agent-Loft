// Clear the launching terminal’s inherited Agent Loft identity so test branches depend on fixture env, not which agent launched runner.
// Clear the launching terminal's identity too: macOS /etc/zshrc and /etc/bashrc source /etc/{zsh,bash}rc_$TERM_PROGRAM.
for (const name of [
  'AGENT_LOFT_AGENT_SESSION_ID',
  'AGENT_LOFT_STRUCTURED_SESSION',
  'AGENT_LOFT_WORKTREE_ID',
  'AGENT_LOFT_WORKSPACE_ID',
  'AGENT_LOFT_RUNTIME_SOURCE_ID',
  'AGENT_LOFT_RUNTIME_SOURCE_INCARNATION',
  'AGENT_LOFT_RUNTIME_SOURCE_PROFILE_PATH',
  'TERM_PROGRAM',
  'TERM_PROGRAM_VERSION',
  'TERM_SESSION_ID'
]) {
  delete process.env[name]
}
