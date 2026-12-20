import { EventEmitter } from 'node:events'
import { afterEach, expect, it, vi } from 'vitest'
import { newestRelease, openRelease, publicReleases, ReleaseChecks } from './loft-releases'

const get = vi.hoisted(() => vi.fn())
vi.mock('node:https', () => ({ get }))
const release = (tag_name: string) => ({
  tag_name,
  draft: false,
  html_url: 'https://invalid.test',
  body: 'do not display'
})
const day = 86_400_000
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  get.mockReset()
})

it('ranks releases by SemVer across stable and prerelease rows', () => {
  const rows = ['v1.9.0', 'v1.10.0-rc.2', 'v1.10.0-rc.11', 'v1.8.1'].map(release)
  expect(newestRelease(rows, '1.6.4')).toBe('v1.10.0-rc.11')
  expect(newestRelease([...rows, release('v1.10.0')], '1.6.4')).toBe('v1.10.0')
  expect(newestRelease(rows, '1.10.0')).toBeUndefined()
  expect(newestRelease([release('v1.6.4')], '1.6.4')).toBeUndefined()
  expect(newestRelease([], '1.6.4')).toBeUndefined()
})

it('rejects drafts, malformed tags and remote URLs', () => {
  const bad = [
    'v1.6.5/../../',
    'v8.0.0?token',
    'v1.6.5#x',
    'v1.6.5\n',
    'v9.0.0-01',
    'v01.6.5',
    'https://invalid.test',
    'v4.0.0%2f'
  ]
  const rows = [...bad.map(release), { tag_name: 'v8.0.0' }, { ...release('v8.9.8'), draft: true }]
  expect(newestRelease(rows, '1.6.4')).toBeUndefined()
  const open = vi.fn(async () => {})
  for (const tag of bad) {
    openRelease(tag, tag, open)
  }
  openRelease('v1.8.1', 'v1.8.0', open)
  expect(open).not.toHaveBeenCalled()
  const tag = newestRelease([release('v2.1.0-beta.3+build')], '1.6.4')
  openRelease(tag, tag, open)
  expect(open).toHaveBeenCalledExactlyOnceWith(
    'https://github.com/YuZhengYYDS/Agent-Loft/releases/tag/v2.1.0-beta.3%2Bbuild'
  )
})

function response(statusCode: number, data: string, link = '') {
  get.mockImplementationOnce((_url, _opts, cb) => {
    const request = new EventEmitter()
    queueMicrotask(() => {
      const res = Object.assign(new EventEmitter(), {
        statusCode,
        headers: { link },
        destroy: vi.fn()
      })
      cb(res)
      res.emit('data', Buffer.from(data))
      res.emit('end')
    })
    return request
  })
}

it('only reads fixed public pages and never follows response URLs', async () => {
  response(200, JSON.stringify([release('v1.7.0')]), '<https://invalid.test>; rel="next"')
  response(200, JSON.stringify([release('v1.10.0')]))
  const signal = new AbortController().signal
  const rows = await publicReleases(signal)
  expect(newestRelease(rows, '1.6.4')).toBe('v1.10.0')
  const url = 'https://api.github.com/repos/YuZhengYYDS/Agent-Loft/releases'
  expect(get.mock.calls.map((call) => call[0])).toEqual([url, `${url}?page=2`])
  expect(get.mock.calls[0][1]).toEqual({
    agent: false,
    signal,
    rejectUnauthorized: true,
    headers: { 'User-Agent': 'Release-Checker', Accept: 'application/vnd.github+json' }
  })
})

it.each([301, 403, 429, 503, 200])(
  'handles invalid response %i quietly with cooldown',
  async (code) => {
    vi.useFakeTimers()
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    response(code, 'private malformed body')
    const publish = vi.fn()
    const service = new ReleaseChecks('1.6.4', publish, vi.fn())
    await service.check()
    await vi.advanceTimersByTimeAsync(600_000)
    await service.check()
    expect(get).toHaveBeenCalledTimes(1)
    expect(publish).toHaveBeenCalledExactlyOnceWith(undefined)
    expect(warn).toHaveBeenCalledExactlyOnceWith('[release] check unavailable')
    service.stop()
  }
)

it('rejects oversized pages', async () => {
  response(200, `${' '.repeat(4 * 1024 * 1024)}[]`)
  await expect(publicReleases(new AbortController().signal)).rejects.toThrow('too large')
})

it('merges concurrent setup, manual requests and repeated window setup, then stops', async () => {
  vi.useFakeTimers()
  const publish = vi.fn()
  const load = vi.fn(async () => [release('v3.0.0')])
  const service = new ReleaseChecks('1.6.4', publish, vi.fn(), load)
  service.start()
  service.start()
  await service.check()
  await service.check()
  expect(load).toHaveBeenCalledTimes(1)
  expect(publish).toHaveBeenCalledExactlyOnceWith('v3.0.0')
  await vi.advanceTimersByTimeAsync(day)
  expect(load).toHaveBeenCalledTimes(2)
  service.stop()
  await vi.advanceTimersByTimeAsync(day)
  expect(load).toHaveBeenCalledTimes(2)
  expect(vi.getTimerCount()).toBe(0)
})

it('honors the last daily check across app launches', async () => {
  vi.useFakeTimers()
  const load = vi.fn(async () => [])
  const service = new ReleaseChecks('1.6.4', vi.fn(), vi.fn(), load)
  service.start(Date.now() - day / 2)
  await vi.advanceTimersByTimeAsync(day / 2 - 1)
  expect(load).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(1)
  expect(load).toHaveBeenCalledTimes(1)
  service.stop()
})

it('times out or aborts when closing without leaving a failure card', async () => {
  vi.useFakeTimers()
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  const publish = vi.fn()
  const service = new ReleaseChecks(
    '1.6.4',
    publish,
    vi.fn(),
    (signal) =>
      new Promise((_, reject) => {
        signal.addEventListener('abort', () => reject(new Error('offline')))
      })
  )
  service.start()
  await vi.advanceTimersByTimeAsync(10_001)
  expect(publish).toHaveBeenCalledExactlyOnceWith(undefined)
  await vi.advanceTimersByTimeAsync(day - 10_001)
  service.stop()
  await vi.advanceTimersByTimeAsync(1)
  expect(publish).toHaveBeenCalledTimes(1)
  expect(vi.getTimerCount()).toBe(0)
})

it.runIf(process.platform === 'darwin')(
  'only publishes a notice, including legacy check and download requests',
  async () => {
    vi.useFakeTimers()
    const app = Object.assign(new EventEmitter(), {
      isPackaged: false,
      getPath: (name: string) => (name === 'appData' ? '/mock' : '/mock/Agent Loft')
    })
    const send = vi.fn()
    vi.doMock('electron', () => ({ app }))
    vi.doMock('./lifecycle/updater-setup', () => ({
      UpdaterSetup: class {
        currentStatus = { state: 'idle' }
        getUpdateStatus() {
          return this.currentStatus
        }
        sendToMainWindow = send
      }
    }))
    vi.doMock('../orca-profiles/cloud-auth/desktop-client-report', () => ({
      setDesktopReportUpdateStatus: vi.fn()
    }))
    const api = await import('./updater-service')
    api.setupAutoUpdater({} as never)
    app.isPackaged = true
    api.setupAutoUpdater(null)
    expect(get).not.toHaveBeenCalled()
    response(200, JSON.stringify([release('v4.0.0-rc.1')]))
    api.setupAutoUpdater({} as never)
    api.setupAutoUpdater({} as never)
    api.checkForUpdatesFromMenu()
    api.downloadUpdate()
    await vi.advanceTimersByTimeAsync(1)
    expect(get).toHaveBeenCalledTimes(1)
    expect(api.getUpdateStatus()).toEqual({ state: 'idle', loftTag: 'v4.0.0-rc.1' })
    expect(api.quitAndInstall()).toEqual({ accepted: false, reason: 'unsupported-install' })
    await vi.advanceTimersByTimeAsync(61000)
    response(200, '[]')
    api.downloadUpdate()
    await vi.advanceTimersByTimeAsync(1)
    expect(api.getUpdateStatus()).toEqual({ state: 'idle' })
    expect(get).toHaveBeenCalledTimes(2)
    app.emit('will-quit')
    expect(vi.getTimerCount()).toBe(0)
  }
)
