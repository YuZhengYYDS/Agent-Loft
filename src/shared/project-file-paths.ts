// Node-only discovery. A malformed, unreadable or dangling primary must never select legacy code.
import { lstatSync } from 'node:fs'
import { lstat } from 'node:fs/promises'
import { join, resolve } from 'node:path'

export const projectFiles = ['agent-loft.yaml', 'orca.yaml'] as const
export const manifestFiles = ['agent-loft-plugin.json', 'orca-plugin.json'] as const
type Names = typeof projectFiles | typeof manifestFiles
const warned = new Set<string>()

export function preferredName(
  root: string,
  names: Names,
  primary: boolean,
  legacy: boolean
): string {
  const key = resolve(root, names[0])
  if (primary && legacy && !warned.has(key)) {
    warned.add(key)
    console.warn(`Both configuration files exist in ${root}. Using only ${names[0]}.`)
  }
  return !primary && legacy ? names[1] : names[0]
}

function present(path: string): boolean {
  try {
    return !!lstatSync(path, { throwIfNoEntry: false })
  } catch {
    return true
  }
}

export function selectedPathSync(root: string, names: Names, exists = present): string {
  return join(
    root,
    preferredName(root, names, exists(join(root, names[0])), exists(join(root, names[1])))
  )
}

export async function selectedPath(root: string, names: Names): Promise<string> {
  const [primary, legacy] = await Promise.all(
    names.map((name) =>
      lstat(join(root, name)).then(
        () => true,
        (error: NodeJS.ErrnoException) => error.code !== 'ENOENT'
      )
    )
  )
  return join(root, preferredName(root, names, primary, legacy))
}
