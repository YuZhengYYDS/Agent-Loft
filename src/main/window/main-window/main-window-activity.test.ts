import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ActivityWindow } from './main-window-activity'

const handlers = new Map<string, (event?: unknown) => unknown>()
const fromWebContents = vi.fn()

vi.mock('electron', () => ({
  BrowserWindow: {
    fromWebContents: (...args: unknown[]) => fromWebContents(...args)
  },
  ipcMain: {
    handle: (channel: string, handler: (event?: unknown) => unknown) => {
      handlers.set(channel, handler)
    },
    removeHandler: (channel: string) => {
      handlers.delete(channel)
    }
  }
}))

function createFakeActivityWindow(opts?: {
  visible?: boolean
  minimized?: boolean
  focused?: boolean
}) {
  const listeners = new Map<string, (() => void)[]>()
  const sent: { channel: string; value: boolean }[] = []
  const state = {
    destroyed: false,
    visible: opts?.visible ?? true,
    minimized: opts?.minimized ?? false,
    focused: opts?.focused ?? false
  }
  const win: ActivityWindow & {
    state: typeof state
    sent: typeof sent
    emit: (event: string) => void
  } = {
    state,
    sent,
    isDestroyed: () => state.destroyed,
    isFocused: () => state.focused,
    isVisible: () => state.visible,
    isMinimized: () => state.minimized,
    on: (event, listener) => {
      const list = listeners.get(event) ?? []
      list.push(listener)
      listeners.set(event, list)
    },
    once: (event, listener) => {
      const list = listeners.get(event) ?? []
      list.push(listener)
      listeners.set(event, list)
    },
    webContents: {
      isDestroyed: () => state.destroyed,
      send: (channel, value) => {
        sent.push({ channel, value })
      }
    },
    emit: (event) => {
      for (const listener of listeners.get(event) ?? []) {
        listener()
      }
    }
  }
  return win
}

describe('main-window-activity per-window first-show tracking', () => {
  beforeEach(() => {
    vi.stubEnv('AGENT_LOFT_BACKGROUND_LAUNCH', '')
    vi.stubEnv('AGENT_LOFT_LOFTD_SIDECAR', '')
    vi.stubEnv('AGENT_LOFT_E2E_HEADLESS', '')
    vi.resetModules()
    handlers.clear()
    fromWebContents.mockReset()
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('keeps windowless renderers live without focus until native visibility takes over', async () => {
    vi.stubEnv('AGENT_LOFT_BACKGROUND_LAUNCH', '1')
    const { attachWindowActivityRelay } = await import('./main-window-activity')
    const win = createFakeActivityWindow({ visible: false })
    attachWindowActivityRelay(win, false)
    const isShown = handlers.get('window:isShown')!
    expect(isShown()).toBe(true)
    expect(handlers.get('window:isActive')!()).toBe(false)

    win.state.minimized = true
    win.emit('minimize')
    expect(isShown()).toBe(false)
    win.state.minimized = false
    win.state.visible = true
    win.emit('restore')
    expect(isShown()).toBe(true)
    win.state.visible = false
    win.emit('hide')
    expect(isShown()).toBe(false)
    win.state.visible = true
    win.emit('show')
    expect(isShown()).toBe(true)
    win.emit('closed')
  })

  it('uses native visibility when the window was created shown', async () => {
    const { attachWindowActivityRelay } = await import('./main-window-activity')
    const win = createFakeActivityWindow()
    attachWindowActivityRelay(win, true)
    expect(handlers.get('window:isShown')!()).toBe(true)
    win.emit('closed')
  })

  it('classifies never-shown primary and secondary windows as hidden even when Windows reports isVisible() true', async () => {
    const { attachWindowActivityRelay, installMainWindowActivityRelay } =
      await import('./main-window-activity')

    const primary = createFakeActivityWindow({ visible: true, minimized: false, focused: false })
    const secondary = createFakeActivityWindow({ visible: true, minimized: false, focused: false })
    const primarySender = { id: 1 }
    const secondarySender = { id: 2 }
    fromWebContents.mockImplementation((sender) =>
      sender === primarySender ? primary : sender === secondarySender ? secondary : null
    )

    const primaryRelay = installMainWindowActivityRelay(primary, false)
    attachWindowActivityRelay(secondary, false)

    const isShownHandler = handlers.get('window:isShown')!
    const isActiveHandler = handlers.get('window:isActive')!

    // Never-shown background windows stay false even though isVisible() reports true.
    expect(isShownHandler({ sender: primarySender })).toBe(false)
    expect(isShownHandler({ sender: secondarySender })).toBe(false)
    expect(isActiveHandler({ sender: primarySender })).toBe(false)

    // Showing the primary window marks ONLY the primary window shown and relays true immediately.
    primary.emit('show')
    expect(isShownHandler({ sender: primarySender })).toBe(true)
    expect(isShownHandler({ sender: secondarySender })).toBe(false)
    expect(primary.sent).toContainEqual({ channel: 'window:shown-changed', value: true })

    // Restoring/focusing the secondary window updates its own first-show state before relaying.
    secondary.state.focused = true
    secondary.emit('focus')
    expect(isShownHandler({ sender: secondarySender })).toBe(true)
    expect(isActiveHandler({ sender: secondarySender })).toBe(true)
    expect(secondary.sent).toContainEqual({ channel: 'window:shown-changed', value: true })

    // Minimizing relays false; restoring relays true.
    secondary.state.minimized = true
    secondary.emit('minimize')
    expect(isShownHandler({ sender: secondarySender })).toBe(false)
    expect(secondary.sent.at(-1)).toEqual({ channel: 'window:shown-changed', value: false })

    primaryRelay.dispose()
    secondary.emit('closed')
  })

  const shownSent = (win: ReturnType<typeof createFakeActivityWindow>): boolean[] =>
    win.sent.filter((entry) => entry.channel === 'window:shown-changed').map((entry) => entry.value)

  it('sends shown again on a query after a restore with no native event, so the next minimize is sent', async () => {
    const { attachWindowActivityRelay } = await import('./main-window-activity')
    const win = createFakeActivityWindow({ focused: true })
    attachWindowActivityRelay(win, true)
    win.state.minimized = true
    win.emit('minimize')
    expect(shownSent(win)).toEqual([false])

    win.state.minimized = false
    expect(handlers.get('window:isShown')!()).toBe(true)
    expect(shownSent(win)).toEqual([false, true])
    expect(win.sent.at(-2)).toEqual({ channel: 'window:active-changed', value: true })

    win.state.minimized = true
    win.emit('minimize')
    expect(shownSent(win)).toEqual([false, true, false])

    // The active query corrects both values too.
    win.state.minimized = false
    expect(handlers.get('window:isActive')!()).toBe(true)
    expect(shownSent(win)).toEqual([false, true, false, true])
    win.emit('closed')
  })

  it('sends nothing on queries while the state is what was last sent', async () => {
    const { attachWindowActivityRelay } = await import('./main-window-activity')
    const win = createFakeActivityWindow()
    attachWindowActivityRelay(win, true)
    // Before any native event nothing has been sent, and a query does not start.
    handlers.get('window:isShown')!()
    handlers.get('window:isActive')!()
    expect(win.sent).toEqual([])
    win.emit('show')
    const sent = win.sent.length
    for (let query = 0; query < 3; query += 1) {
      expect(handlers.get('window:isShown')!()).toBe(true)
      expect(handlers.get('window:isActive')!()).toBe(false)
    }
    expect(win.sent).toHaveLength(sent)
    win.emit('closed')
  })

  it('leaves a never-shown window never shown after queries', async () => {
    const { attachWindowActivityRelay } = await import('./main-window-activity')
    // Windows reports isVisible() true for a background window that was never shown.
    const win = createFakeActivityWindow({ visible: true, focused: true })
    attachWindowActivityRelay(win, false)
    win.emit('blur')
    expect(shownSent(win)).toEqual([false])
    for (let query = 0; query < 2; query += 1) {
      expect(handlers.get('window:isShown')!()).toBe(false)
      expect(handlers.get('window:isActive')!()).toBe(false)
    }
    expect(shownSent(win)).toEqual([false])
    win.emit('show')
    expect(shownSent(win)).toEqual([false, true])
    win.emit('closed')
  })

  it('answers false and sends nothing for a destroyed or closed window', async () => {
    const { attachWindowActivityRelay } = await import('./main-window-activity')
    const win = createFakeActivityWindow()
    const other = createFakeActivityWindow()
    const sender = { id: 1 }
    fromWebContents.mockImplementation((from) => (from === sender ? win : null))
    attachWindowActivityRelay(win, true)
    attachWindowActivityRelay(other, true)
    win.state.minimized = true
    win.emit('minimize')
    const sent = win.sent.length

    win.state.minimized = false
    win.state.destroyed = true
    expect(handlers.get('window:isShown')!({ sender })).toBe(false)
    expect(handlers.get('window:isActive')!({ sender })).toBe(false)
    win.emit('closed')
    win.state.destroyed = false
    expect(handlers.get('window:isShown')!({ sender })).toBe(true)
    expect(win.sent).toHaveLength(sent)
    other.emit('closed')
  })
})
