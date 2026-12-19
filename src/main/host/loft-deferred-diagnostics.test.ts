import { EventEmitter } from 'node:events'
import { afterEach, expect, it, vi } from 'vitest'
import { scheduleSecretProtectionGapReport } from './deferred-secret-protection-report'

const mock = vi.hoisted(() => ({
  probe: vi.fn(),
  report: vi.fn(),
  once: vi.fn()
}))
vi.mock('electron', () => ({ app: { once: mock.once } }))
vi.mock('../browser/hidden-helper-window', () => ({ isHiddenHelperContents: () => false }))
vi.mock('../../shared/secure-storage/secret-store', () => ({
  getSecretStore: () => ({ asyncProtection: { isProtectedAsync: mock.probe } })
}))
vi.mock('./secret-protection-report', () => ({ reportSecretProtectionGap: mock.report }))

afterEach(() => {
  vi.useRealTimers()
  vi.resetAllMocks()
})

it.skipIf(process.platform !== 'darwin').each([true, false])('runs the macOS diagnostic once with first paint = %s', async (paint) => {
  vi.useFakeTimers()
  const log = vi.fn()
  const ready = Promise.withResolvers<void>()
  mock.probe.mockRejectedValue(new Error('fixture refusal'))
  scheduleSecretProtectionGapReport({
    dataFile: '/fixture',
    deferUntilFirstWindow: true,
    awaitPty: () => ready.promise,
    log
  })
  const window = new EventEmitter()
  mock.once.mock.calls[0][1]({}, window)
  if (paint) {
    window.emit('ready-to-show')
  }
  await vi.advanceTimersByTimeAsync(16_000)
  expect(mock.probe).not.toHaveBeenCalled()
  ready.resolve()
  window.emit('ready-to-show')
  await vi.advanceTimersByTimeAsync(60_000)
  expect(mock.probe).toHaveBeenCalledTimes(1)
  expect(log).toHaveBeenCalledTimes(1)
  expect(mock.report).not.toHaveBeenCalled()
})
