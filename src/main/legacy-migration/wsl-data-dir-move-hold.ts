/** Launches into a distro wait while `1.8.0/wsl-data-dir` checks, moves and rewrites its data folder. */
const holds = new Map<string, Promise<void>>()

const keyOf = (distro: string): string => distro.trim().toLowerCase()

export async function holdWslLaunchesDuring<T>(distro: string, pass: () => Promise<T>): Promise<T> {
  let release = (): void => {}
  const held = new Promise<void>((resolve) => {
    release = resolve
  })
  const key = keyOf(distro)
  holds.set(key, held)
  try {
    return await pass()
  } finally {
    if (holds.get(key) === held) {
      holds.delete(key)
    }
    release()
  }
}

/** Resolves at once unless a move pass holds `distro` (null: any held distro). */
export async function waitForWslDataDirMove(distro: string | null | undefined): Promise<void> {
  const name = distro?.trim()
  await (name ? holds.get(keyOf(name)) : Promise.all(holds.values()))
}
