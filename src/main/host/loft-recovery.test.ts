import { EventEmitter } from 'node:events'
import { mkdtempSync, rmSync, writeFileSync, readFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { showRecovery } from '../../preload/loft-recovery'

const url = 'file:///mock/app.asar/out/renderer/index.html'
const roots: string[] = []
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true })
  }
})

async function setup(mode = 'failure') {
  vi.resetModules()
  vi.doMock('../../shared/loft-build', () => ({
    BUNDLE_ID: mode === 'trial' ? 'mock.trial' : 'com.yuzheng.agentloft.studio'
  }))
  const { prepareVault } = await import('./local-vault')
  const recovery = await import('./loft-recovery')
  const base = mkdtempSync(join(tmpdir(), 'mock-recovery-'))
  roots.push(base)
  const root = join(base, mode === 'custom' ? 'custom' : 'Agent Loft')
  mkdirSync(root, { mode: 0o700 })
  const file = join(root, 'linear-token.enc')
  if (mode !== 'normal') {
    writeFileSync(file, 'v10synthetic')
  }
  const paths: Record<string, string> = {
    appData: base,
    temp: base,
    userData: root,
    sessionData: root
  }
  const app = Object.assign(new EventEmitter(), {
    isPackaged: !['dev', 'normal'].includes(mode),
    getPath: (name: string) => paths[name],
    setPath: (name: string, value: string) => {
      paths[name] = value
    },
    relaunch: vi.fn()
  })
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  expect(process.resourcesPath).toBeUndefined()
  prepareVault(app as never)
  const keys = ['ORCA_USER_DATA_PATH', 'ORCA_DEV_USER_DATA_PATH', 'AGENT_LOFT_USER_DATA_PATH']
  for (const key of keys) {
    vi.stubEnv(key, paths.userData)
  }
  const frame = { url }
  const contents = Object.assign(new EventEmitter(), {
    mainFrame: frame,
    ipc: new EventEmitter(),
    isDestroyed: () => false,
    getURL: () => url,
    send: vi.fn()
  })
  const win = { webContents: contents, isDestroyed: () => false, isFocused: () => true }
  let busy = false
  const quit = vi.fn(() => {
    busy = true
  })
  recovery.installRecoveryQuit(app as never, () => busy, quit)
  let current = win
  const attach = () =>
    recovery.attachRecovery(app as never, current as never, () => current as never, url)
  attach()
  contents.emit('did-finish-load')
  const sender = { sender: contents, senderFrame: frame }
  const click = (action: string, event: unknown = sender, ...extra: unknown[]) =>
    contents.ipc.emit('loft:recovery-action', event, action, ...extra)
  return {
    app,
    contents,
    frame,
    paths,
    root,
    file,
    quit,
    click,
    sender,
    keys,
    win,
    reopen: () => {
      const next = Object.assign(new EventEmitter(), {
        mainFrame: { url },
        ipc: new EventEmitter(),
        isDestroyed: () => false,
        getURL: () => url,
        send: vi.fn()
      })
      current = { ...win, webContents: next }
      attach()
      next.emit('did-finish-load')
      return next
    },
    abort: () => {
      busy = false
      recovery.cancelRecoveryQuit()
    }
  }
}

it.each(['normal', 'dev', 'trial', 'custom'])(
  'leaves %s without recovery controls',
  async (mode) => {
    const t = await setup(mode)
    expect(t.contents.send).not.toHaveBeenCalled()
    t.click('retry')
    expect(t.quit).not.toHaveBeenCalled()
    if (mode === 'normal') {
      expect(t.paths.userData).toBe(t.root)
    } else {
      expect(readFileSync(t.file, 'utf8')).toBe('v10synthetic')
    }
  }
)

it.runIf(process.platform === 'darwin')(
  'rejects guests, child frames, navigation, inactive windows and payloads',
  async () => {
    const t = await setup()
    expect(t.contents.send).toHaveBeenCalledWith('loft:recovery-banner')
    t.click('retry', { ...t.sender, sender: {} })
    t.click('exit', { ...t.sender, senderFrame: { url } })
    t.frame.url = 'https://invalid.example/'
    t.click('retry')
    t.frame.url = url
    t.click('retry', t.sender, '--unsafe')
    t.click('other')
    t.win.isFocused = () => false
    t.click('exit')
    t.win.isFocused = () => true
    t.paths.sessionData = t.root
    t.click('retry')
    expect(t.quit).not.toHaveBeenCalled()
  }
)

it.runIf(process.platform === 'darwin')('clears a vetoed retry and allows exit alone', async () => {
  const t = await setup()
  t.click('retry')
  t.abort()
  t.click('exit')
  t.click('retry')
  expect(t.quit).toHaveBeenCalledTimes(2)
  t.app.emit('quit', {}, 0)
  expect(t.app.relaunch).not.toHaveBeenCalled()
})

it.runIf(process.platform === 'darwin')(
  'commits once after quit, leaving a second failure idle',
  async () => {
    const t = await setup()
    t.click('retry')
    t.click('retry')
    expect(t.quit).toHaveBeenCalledTimes(1)
    expect(t.app.relaunch).not.toHaveBeenCalled()
    expect(t.paths.userData).not.toBe(t.root)
    expect(t.paths.sessionData).toBe(t.paths.userData)
    t.app.emit('quit', {}, 0)
    t.app.emit('quit', {}, 0)
    expect(t.app.relaunch).toHaveBeenCalledTimes(1)
    expect(t.app.relaunch).toHaveBeenCalledWith({ args: ['--retry-loft-credentials'] })
    for (const key of t.keys) {
      expect(process.env[key]).toBeUndefined()
    }
    expect(readFileSync(t.file, 'utf8')).toBe('v10synthetic')
    const next = await setup()
    next.app.emit('quit', {}, 0)
    expect(next.app.relaunch).not.toHaveBeenCalled()
  }
)

it('uses accessible native controls and accepts only trusted activation', () => {
  const buttons: {
    textContent: string
    onclick: (event: { isTrusted: boolean }) => void
    style: { cssText: string }
  }[] = []
  const element = () => ({
    style: {},
    setAttribute: vi.fn(),
    append: vi.fn(),
    attachShadow: () => ({ append: vi.fn() })
  })
  vi.stubGlobal('document', {
    body: element(),
    createElement: (tag: string) => {
      const node = element()
      if (tag === 'button') {
        buttons.push(node as never)
      }
      return node
    }
  })
  const send = vi.fn()
  showRecovery(send)
  expect(buttons.map((button) => button.textContent)).toEqual(['重试迁移', '退出'])
  for (const button of buttons) {
    expect(button.style.cssText).toContain('no-drag')
    button.onclick({ isTrusted: false })
    button.onclick({ isTrusted: true })
  }
  expect(send.mock.calls).toEqual([['retry'], ['exit']])
})

it.runIf(process.platform === 'darwin')(
  'rearms only the reopened main window after cancellation',
  async () => {
    const t = await setup()
    t.click('retry')
    t.click('retry')
    expect(t.quit).toHaveBeenCalledTimes(1)
    t.abort()
    expect(t.app.relaunch).not.toHaveBeenCalled()
    const next = t.reopen()
    expect(next.send).toHaveBeenCalledWith('loft:recovery-banner')
    t.click('retry')
    expect(t.quit).toHaveBeenCalledTimes(1)
    const sender = { sender: next, senderFrame: next.mainFrame }
    next.ipc.emit('loft:recovery-action', sender, 'retry')
    next.ipc.emit('loft:recovery-action', sender, 'retry')
    expect(t.quit).toHaveBeenCalledTimes(2)
    expect(t.app.relaunch).not.toHaveBeenCalled()
    t.app.emit('quit', {}, 0)
    expect(t.app.relaunch).toHaveBeenCalledTimes(1)
  }
)

it.runIf(process.platform === 'darwin')(
  'never queues relaunch after repeated cancellations and plain quit',
  async () => {
    const t = await setup()
    for (let attempt = 0; attempt < 3; attempt++) {
      t.click('retry')
      t.click('retry')
      t.abort()
      expect(t.app.relaunch).not.toHaveBeenCalled()
    }
    expect(t.quit).toHaveBeenCalledTimes(3)
    t.app.emit('quit', {}, 0)
    expect(t.app.relaunch).not.toHaveBeenCalled()
  }
)
