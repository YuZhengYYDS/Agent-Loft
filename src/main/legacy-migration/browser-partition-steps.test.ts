import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  LEGACY_PARTITION_FOLDER_PREFIX,
  LEGACY_PARTITION_NAME_PREFIX
} from '../../shared/legacy/orca-persisted-names'
import { BROWSER_PARTITION_STEP } from './browser-partition-steps'
import type { ProfileMigrationContext } from './profile-file-steps'

const roots: string[] = []
afterEach(() => {
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true })
  }
})

const DIGEST = 'a'.repeat(64)
const OLD = (rest: string): string => `${LEGACY_PARTITION_NAME_PREFIX}${rest}`
const OLD_FOLDER = (rest: string): string => `${LEGACY_PARTITION_FOLDER_PREFIX}${rest}`
const NEW = (rest: string): string => `persist:loft-${rest}`

function write(path: string, content: string): void {
  mkdirSync(join(path, '..'), { recursive: true })
  writeFileSync(path, content)
}

const readJson = (path: string): unknown => JSON.parse(readFileSync(path, 'utf8'))

function run(root: string): void {
  const context: ProfileMigrationContext = { root, log: () => {} }
  expect(BROWSER_PARTITION_STEP.run(context)).toEqual({ status: 'done' })
}

function seed(): string {
  const root = mkdtempSync(join(tmpdir(), 'loft-partitions-'))
  roots.push(root)
  write(
    join(root, 'browser-route-partition-bindings.json'),
    JSON.stringify({ version: 1, bindings: { [OLD(`browser-v1-${DIGEST}`)]: { owner: 'h1' } } })
  )
  write(
    join(root, 'browser-session-meta.json'),
    JSON.stringify({
      profiles: [{ id: 'work', partition: OLD('browser-work'), label: `${OLD('browser')} tab` }],
      pendingCookieImports: { [OLD('browser')]: 'old', [NEW('browser')]: 'new' }
    })
  )
  write(
    join(root, 'browser-extensions', 'ext-1', 'profile-state.json'),
    JSON.stringify({ partitions: [OLD('profile-p1-browser-default')] })
  )
  write(join(root, 'Partitions', OLD_FOLDER('browser'), 'Cookies'), 'cookie-db')
  write(join(root, 'Partitions', OLD_FOLDER(`browser-v1-${DIGEST}`), 'Cookies'), 'route-cookies')
  write(join(root, 'Partitions', OLD_FOLDER('plugin-k1'), 'Local Storage'), 'plugin')
  write(join(root, 'Partitions', `${OLD_FOLDER('plugin-k2')}.pending-clear`), '1')
  write(join(root, 'Partitions', 'agent-loft-team', 'Cookies'), 'team')
  write(
    join(
      root,
      'browser-session-cookies',
      'route-partitions',
      `${OLD_FOLDER(`browser-v1-${DIGEST}`)}.json`
    ),
    '{"format":"snapshot"}'
  )
  return root
}

describe('1.8.0/browser-partitions', () => {
  it('renames partition names in metadata, then moves their folders and snapshots', () => {
    const root = seed()
    run(root)
    expect(readJson(join(root, 'browser-route-partition-bindings.json'))).toEqual({
      version: 1,
      bindings: { [NEW(`browser-v1-${DIGEST}`)]: { owner: 'h1' } }
    })
    expect(readJson(join(root, 'browser-session-meta.json'))).toEqual({
      profiles: [{ id: 'work', partition: NEW('browser-work'), label: `${OLD('browser')} tab` }],
      // A key both builds wrote keeps the 1.8.0 entry.
      pendingCookieImports: { [NEW('browser')]: 'new' }
    })
    expect(readJson(join(root, 'browser-extensions', 'ext-1', 'profile-state.json'))).toEqual({
      partitions: [NEW('profile-p1-browser-default')]
    })
    expect(readdirSync(join(root, 'Partitions')).sort()).toEqual(
      [
        'agent-loft-team',
        'loft-browser',
        `loft-browser-v1-${DIGEST}`,
        'loft-plugin-k1',
        'loft-plugin-k1.pending-clear',
        'loft-plugin-k2.pending-clear'
      ].sort()
    )
    expect(readFileSync(join(root, 'Partitions', 'loft-browser', 'Cookies'), 'utf8')).toBe(
      'cookie-db'
    )
    expect(readdirSync(join(root, 'browser-session-cookies', 'route-partitions'))).toEqual([
      `loft-browser-v1-${DIGEST}.json`
    ])
  })

  it('finishes a run interrupted after some folders moved, and a second run changes nothing', () => {
    const root = seed()
    // A crash after the metadata and one folder moved.
    run(root)
    write(join(root, 'Partitions', OLD_FOLDER('browser'), 'Cookies-journal'), 'late')
    run(root)
    expect(existsSync(join(root, 'Partitions', OLD_FOLDER('browser')))).toBe(false)
    expect(readFileSync(join(root, 'Partitions', 'loft-browser', 'Cookies-journal'), 'utf8')).toBe(
      'late'
    )
    const snapshot = (): string =>
      JSON.stringify(
        readdirSync(root, { recursive: true })
          .map(String)
          .sort()
          .map((entry) => {
            const path = join(root, entry)
            return [entry, statSync(path).isFile() ? readFileSync(path, 'utf8') : null]
          })
      )
    const before = snapshot()
    run(root)
    expect(snapshot()).toBe(before)
  })
})
