// Dependency-free, so code the CLI also compiles can ask without loading the daemon modules.
let counter: (() => Promise<number | null>) | null = null

/** Set once this process owns a terminal daemon. */
export function setLiveTerminalCounter(next: () => Promise<number | null>): void {
  counter = next
}

/** Live terminals in this process's daemon; null when it has none or cannot tell. */
export async function countLiveTerminals(): Promise<number | null> {
  return counter ? counter().catch(() => null) : null
}
