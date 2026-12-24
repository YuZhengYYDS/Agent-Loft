// Which bots' sessions would not start when a group change failed for that, kept beside the error
// so the error itself (and every message made from it) stays as it was.

const startFailures = new WeakMap<object, ReadonlyMap<string, unknown>>()

/** Marks `error` as thrown because these bots (each with its own error) could not start. */
export function noteBotsThatCouldNotStart(
  error: unknown,
  failures: ReadonlyMap<string, unknown>
): void {
  if (typeof error === 'object' && error !== null && failures.size > 0) {
    startFailures.set(error, new Map([...(startFailures.get(error) ?? []), ...failures]))
  }
}

/** The bots whose session would not start, by id, when that is why a group change failed. */
export function botsThatCouldNotStart(error: unknown): ReadonlyMap<string, unknown> {
  return (typeof error === 'object' && error !== null && startFailures.get(error)) || new Map()
}
