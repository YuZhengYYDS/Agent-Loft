import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { app, BrowserWindow } from 'electron'
import { applyBackgroundActivationPolicy } from '../../window/activation/foreground-activation-policy'
import { writeElectronFixtureResult } from '../../browser/electron-fixtures/electron-fixture-result'

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

async function run(): Promise<void> {
  const home = process.env.HOME
  const probeDir = process.env.LOFT_INDEXEDDB_PROBE_DIR
  if (!home || !probeDir) {
    throw new Error('Missing isolated home or probe folder')
  }
  for (const name of ['home', 'appData', 'userData'] as const) {
    const path = name === 'home' ? home : join(home, name)
    mkdirSync(path, { recursive: true })
    app.setPath(name, path)
  }
  app.on('window-all-closed', () => {})
  applyBackgroundActivationPolicy()
  await app.whenReady()
  const page = join(probeDir, 'probe.html')
  writeFileSync(page, '<!doctype html><meta charset="utf-8"><script src="probe.js"></script>')
  // Hidden: the probe only needs a file:// origin like the packaged app's.
  const window = new BrowserWindow({ show: false, webPreferences: { sandbox: true } })
  await window.loadFile(page)
  let result: unknown = null
  for (let attempt = 0; attempt < 300 && result === null; attempt++) {
    result = await window.webContents.executeJavaScript('window.__probeResult ?? null')
    if (result === null) {
      await wait(50)
    }
  }
  await writeElectronFixtureResult(result)
  window.destroy()
  app.exit(0)
}

run().catch((error: unknown) => {
  process.stderr.write(`${String(error instanceof Error ? error.stack : error)}\n`)
  app.exit(1)
})
