// An idle compaction gives way: input that reaches the chat while it runs ends it with a turn-only
// interrupt (the agent and the queue stay), so that input is the next turn instead of waiting it out.

export type IdleCompactionYieldDeps = {
  /** Calls `changed` on each journal commit until the returned release. */
  observe: (changed: () => void) => () => void
  /** Input besides the compaction itself waits for the chat. */
  inputWaiting: () => Promise<boolean>
  /** Turn-only interrupt of the compaction's own turn; false while that turn has not opened yet (or
   *  already ended, which releases the watch). */
  interrupt: () => Promise<boolean>
  warn: (message: string, error: unknown) => void
}

/** Watches until released; stops at the first interrupt the provider takes. */
export function yieldIdleCompactionToInput(deps: IdleCompactionYieldDeps): () => void {
  let done = false
  let checking = false
  let again = false
  let stop: (() => void) | null = null
  const release = (): void => {
    done = true
    stop?.()
    stop = null
  }
  const check = async (): Promise<void> => {
    if (checking) {
      again = true
      return
    }
    checking = true
    try {
      do {
        again = false
        if (done) {
          return
        }
        if ((await deps.inputWaiting()) && !done && (await deps.interrupt())) {
          release()
          return
        }
      } while (again)
    } catch (error) {
      deps.warn('an idle compaction could not give way to new input', error)
    } finally {
      checking = false
    }
  }
  stop = deps.observe(() => void check())
  if (done) {
    stop()
  }
  void check()
  return release
}
