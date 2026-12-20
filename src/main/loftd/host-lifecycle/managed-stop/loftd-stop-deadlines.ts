// Keep imports dependency-free for short-lived stop-completion commands.
export const LOFTD_SHUTDOWN_DEADLINE_MS = 15_000
export const LOFTD_DAEMON_RETIREMENT_TIMEOUT_MS = 5_000
export const LOFTD_MANAGED_STOP_PREPARE_DEADLINE_MS = 2 * LOFTD_DAEMON_RETIREMENT_TIMEOUT_MS

export const LOFTD_STOP_COMPLETION_POLL_MS = 250
// Retirement precedes the shutdown deadline; budget for both plus polling slack.
export const LOFTD_STOP_COMPLETION_BUDGET_MS =
  LOFTD_MANAGED_STOP_PREPARE_DEADLINE_MS + LOFTD_SHUTDOWN_DEADLINE_MS + 5_000
export const LOFTD_STOP_COMPLETION_POLL_ATTEMPTS = Math.ceil(
  LOFTD_STOP_COMPLETION_BUDGET_MS / LOFTD_STOP_COMPLETION_POLL_MS
)
