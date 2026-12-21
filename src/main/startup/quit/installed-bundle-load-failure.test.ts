import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, expect, it, vi } from 'vitest'
import { spawnWorkerThread } from '../../worker-threads/worker-thread-spawn'
import {
  installedBundleReplacedSeen,
  onInstalledBundleLoadFailure
} from './installed-bundle-load-failure'

const outside = mkdtempSync(join(tmpdir(), 'loft-outside-'))
const resources = mkdtempSync(join(tmpdir(), 'loft-resources-'))
afterAll(() => {
  rmSync(outside, { recursive: true, force: true })
  rmSync(resources, { recursive: true, force: true })
})

const failure = (worker: ReturnType<typeof spawnWorkerThread>) =>
  new Promise<{ code?: unknown }>((resolve) => worker.once('error', resolve))

it('notes only a missing file of the app bundle itself, once, through a real worker', async () => {
  Object.defineProperty(process, 'resourcesPath', { value: resources, configurable: true })
  const listener = vi.fn()
  onInstalledBundleLoadFailure(listener)

  // A missing file elsewhere (a user's plugin, a temp folder) says nothing about the bundle.
  const elsewhere = spawnWorkerThread(join(outside, 'gone.js'), { name: 'loft-usage-scan' })
  expect((await failure(elsewhere)).code).toMatch(/MODULE_NOT_FOUND/)
  expect(installedBundleReplacedSeen()).toBe(false)

  const entry = join(resources, 'app.asar', 'out', 'main', 'chunk-gone.js')
  for (let i = 0; i < 2; i += 1) {
    const gone = spawnWorkerThread(entry, { name: 'loft-usage-scan' })
    expect((await failure(gone)).code).toMatch(/MODULE_NOT_FOUND/)
  }
  expect(installedBundleReplacedSeen()).toBe(true)
  expect(listener).toHaveBeenCalledTimes(1)
})
