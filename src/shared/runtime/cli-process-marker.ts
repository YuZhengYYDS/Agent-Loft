const CLI_PROCESS = Symbol.for('agent-loft.cli-process')

/** Marks this process as the CLI, which must keep its caller's terminal identity. */
export function markCliProcess(): void {
  ;(globalThis as Record<symbol, unknown>)[CLI_PROCESS] = true
}

export function isCliProcess(): boolean {
  return (globalThis as Record<symbol, unknown>)[CLI_PROCESS] === true
}
