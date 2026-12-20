import { lstatSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { adoptCodexHomeBookkeeping } from './codex-home-names'
import type { MigrationStepResult } from './migration-runner'

function isDirectory(path: string): boolean {
  try {
    const stats = lstatSync(path)
    return stats.isDirectory() && !stats.isSymbolicLink()
  } catch {
    return false
  }
}

/** The Codex homes a profile keeps: its runtime home and every managed account's home. */
export function profileCodexHomes(root: string): string[] {
  const homes = [join(root, 'codex-runtime-home', 'home')]
  let accounts: string[] = []
  try {
    accounts = readdirSync(join(root, 'codex-accounts'))
  } catch {}
  for (const account of accounts) {
    homes.push(join(root, 'codex-accounts', account, 'home'))
  }
  return homes.filter(isDirectory)
}

/** Moves the bookkeeping in each home; a file that cannot move now moves on its next read. */
export function moveCodexHomeBookkeeping(homes: readonly string[]): MigrationStepResult {
  for (const home of homes) {
    adoptCodexHomeBookkeeping(home)
  }
  return { status: 'done' }
}
