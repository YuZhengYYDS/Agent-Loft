import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, expect, it, vi } from 'vitest'
import {
  onWorkerThreadModuleMissing,
  refuseWorkerThreadsFromReplacedBundle,
  spawnWorkerThread,
  WORKER_BUNDLE_REPLACED_CODE
} from './worker-thread-spawn'

const folder = mkdtempSync(join(tmpdir(), 'worker-spawn-'))
afterAll(() => rmSync(folder, { recursive: true, force: true }))

const failure = (worker: ReturnType<typeof spawnWorkerThread>) =>
  new Promise<{ code?: unknown }>((resolve) => worker.once('error', resolve))

it('reports a worker whose module is missing, then loads no worker file once the bundle was replaced', async () => {
  const missing = vi.fn()
  onWorkerThreadModuleMissing(missing)
  const gone = spawnWorkerThread(join(folder, 'chunk-gone.js'), { name: 'orca-usage-scan' })
  expect((await failure(gone)).code).toMatch(/MODULE_NOT_FOUND/)
  expect(missing).toHaveBeenCalledTimes(1)

  // A worker file that would run if loaded: it marks the disk, so a load is visible.
  const marker = join(folder, 'loaded')
  const entry = join(folder, 'entry.js')
  writeFileSync(entry, `require('node:fs').writeFileSync(${JSON.stringify(marker)}, 'x')`)
  refuseWorkerThreadsFromReplacedBundle()
  const refused = spawnWorkerThread(entry, { name: 'orca-usage-scan' })
  expect((await failure(refused)).code).toBe(WORKER_BUNDLE_REPLACED_CODE)
  await new Promise((resolve) => refused.once('exit', resolve))
  expect(existsSync(marker)).toBe(false)
  expect(missing).toHaveBeenCalledTimes(1)
})
