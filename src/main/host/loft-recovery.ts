import type { App, BrowserWindow } from 'electron'
import { startsFromReplacedBundleRefused } from '../worker-threads/replaced-bundle-starts'

let temporary: string | undefined
let pending: 'retry' | 'exit' | undefined
let requestQuit: (() => void) | undefined

export function enableRecovery(path: string): void {
  temporary = path
}

export function cancelRecoveryQuit(): void {
  pending = undefined
}

// Electron relaunch registration survives a veto. Defer it until quit is irrevocable.
export function installRecoveryQuit(app: App, busy: () => boolean, quit: () => void): void {
  if (!temporary) {
    return
  }
  requestQuit = () => {
    if (busy()) {
      cancelRecoveryQuit()
      return
    }
    try {
      quit()
      if (!busy()) {
        cancelRecoveryQuit()
      }
    } catch {
      cancelRecoveryQuit()
    }
  }
  app.once('quit', (_event, code) => {
    if (pending !== 'retry' || code !== 0) {
      return
    }
    cancelRecoveryQuit()
    // A fresh packaged launch computes both userData and sessionData from appData.
    // Never redirect the dying process's open stores to the original profile.
    delete process.env.AGENT_LOFT_USER_DATA_PATH
    delete process.env.ORCA_USER_DATA_PATH
    delete process.env.AGENT_LOFT_DEV_USER_DATA_PATH
    delete process.env.ORCA_DEV_USER_DATA_PATH
    // A replaced bundle is opened anew by the person; this process never relaunches it.
    if (startsFromReplacedBundleRefused()) {
      console.warn('Agent Loft 已在磁盘上被替换，请手动重新打开后重试迁移。')
      return
    }
    try {
      const result: unknown = app.relaunch({ args: ['--retry-loft-credentials'] })
      if (result === false) {
        console.warn('无法自动重启，请手动重试迁移。')
      }
    } catch {
      console.warn('无法自动重启，请手动重试迁移。')
    }
  })
}

export function attachRecovery(
  app: App,
  window: BrowserWindow,
  current: () => BrowserWindow | null,
  url: string
): void {
  if (!temporary) {
    return
  }
  const contents = window.webContents
  const trusted = (): boolean =>
    !window.isDestroyed() &&
    current() === window &&
    !contents.isDestroyed() &&
    contents.getURL() === url &&
    contents.mainFrame.url === url &&
    app.getPath('userData') === temporary &&
    app.getPath('sessionData') === temporary

  contents.on('did-finish-load', () => {
    if (trusted()) {
      contents.send('loft:recovery-banner')
    }
  })
  contents.ipc.on('loft:recovery-action', (event, action: unknown, ...extra: unknown[]) => {
    if (!requestQuit || pending || extra.length || (action !== 'retry' && action !== 'exit')) {
      return
    }
    if (
      !trusted() ||
      !window.isFocused() ||
      event.sender !== contents ||
      event.senderFrame !== contents.mainFrame
    ) {
      return
    }
    pending = action
    requestQuit()
  })
}
