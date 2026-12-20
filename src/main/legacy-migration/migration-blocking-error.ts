/** Thrown by a step when continuing would corrupt data; the caller stops startup and names the log. */
export class MigrationBlockingError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options)
    this.name = 'MigrationBlockingError'
  }
}
