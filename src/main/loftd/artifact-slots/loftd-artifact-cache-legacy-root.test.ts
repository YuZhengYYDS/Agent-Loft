import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { LEGACY_ARTIFACT_CACHE_DIR } from '../../../shared/legacy/orca-persisted-names'
import { pruneDesktopLoftdArtifactCache } from './loftd-artifact-cache-retention'

const SLOT = '1.7.1+0123456789ab'
let userData = ''

beforeEach(() => {
  userData = mkdtempSync(join(tmpdir(), 'loftd-legacy-cache-'))
})
afterEach(() => rmSync(userData, { recursive: true, force: true }))

function legacySlot(): string {
  const slot = join(userData, LEGACY_ARTIFACT_CACHE_DIR, 'linux-x64', SLOT)
  mkdirSync(slot, { recursive: true })
  writeFileSync(join(slot, 'loftd.js'), 'entry')
  return slot
}

describe('the 1.7.x slot cache', () => {
  it('stays while a terminal daemon runs from it, and goes once none does', async () => {
    const slot = legacySlot()
    mkdirSync(join(userData, 'daemon'))
    const record = join(userData, 'daemon', 'daemon-v74.pid')
    writeFileSync(record, JSON.stringify({ pid: process.pid, entryPath: join(slot, 'loftd.js') }))

    await pruneDesktopLoftdArtifactCache(userData)
    expect(existsSync(join(slot, 'loftd.js'))).toBe(true)

    rmSync(record)
    await pruneDesktopLoftdArtifactCache(userData)
    expect(existsSync(join(userData, LEGACY_ARTIFACT_CACHE_DIR))).toBe(false)
  })
})

it('pins a slot a relay daemon runs from', async () => {
  const slot = legacySlot()
  mkdirSync(join(userData, 'daemon', 'relay'), { recursive: true })
  writeFileSync(
    join(userData, 'daemon', 'relay', 'daemon-v74.pid'),
    JSON.stringify({ pid: process.pid, entryPath: join(slot, 'loftd.js') })
  )
  await pruneDesktopLoftdArtifactCache(userData)
  expect(existsSync(join(slot, 'loftd.js'))).toBe(true)
})

it('deletes a trash folder an earlier run left behind', async () => {
  const trash = join(userData, `${LEGACY_ARTIFACT_CACHE_DIR}.trash-1-2`)
  mkdirSync(join(trash, 'linux-x64'), { recursive: true })
  await pruneDesktopLoftdArtifactCache(userData)
  expect(existsSync(trash)).toBe(false)
})
