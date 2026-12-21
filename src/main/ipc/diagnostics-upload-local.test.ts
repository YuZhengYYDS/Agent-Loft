import type * as NodeFs from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CollectedBundle } from '../observability/bundle'
import type { IpcHandleListener } from './lazy-ipc-handle-group'
import type { IpcMainInvokeEvent } from 'electron'

const electronApp = vi.hoisted(() => ({
  isPackaged: true,
  getPath: () => '/tmp',
  getVersion: () => '1.6.5-test'
}))
const mocks = vi.hoisted(() => ({
  showMessageBox: vi.fn(),
  openPath: vi.fn(),
  collect: vi.fn(),
  remove: vi.fn(),
  status: vi.fn(),
  upload: vi.fn()
}))

vi.mock('node:fs', async () => {
  const actual = await vi.importActual<typeof NodeFs>('node:fs')
  return {
    ...actual,
    existsSync: () => true,
    mkdirSync: vi.fn(),
    writeFileSync: vi.fn(),
    unlinkSync: vi.fn()
  }
})
vi.mock('electron', () => ({
  app: electronApp,
  dialog: { showMessageBox: mocks.showMessageBox },
  ipcMain: { handle: vi.fn() },
  shell: { openPath: mocks.openPath }
}))
vi.mock('../observability', () => ({
  collectDiagnosticBundle: mocks.collect,
  deleteDiagnosticBundle: mocks.remove,
  getDiagnosticsStatus: mocks.status,
  uploadDiagnosticBundle: mocks.upload
}))

import { diagnosticUploadEndpoint, registerDiagnosticsHandlers } from './diagnostics'

const ENDPOINT = 'https://diagnostics.invalid/token'
const bundle: CollectedBundle = {
  bundleSubmissionId: 'localbundleabcdefghijklmnop',
  payload: '{"type":"meta"}\n',
  bytes: 16,
  spanCount: 1
}

describe('diagnostics upload in a packaged Agent Loft build', () => {
  let handlers: Map<string, IpcHandleListener>
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: handlers never inspect the invoke event.
  const invoke = (channel: string, ...args: unknown[]) =>
    handlers.get(channel)?.({} as IpcMainInvokeEvent, ...args)

  beforeEach(() => {
    electronApp.isPackaged = true
    // Every way an endpoint can be named: the build constants and the environment.
    vi.stubGlobal('LOFT_DIAGNOSTICS_TOKEN_URL', ENDPOINT)
    vi.stubGlobal('LOFT_BUILD_IDENTITY', 'stable')
    vi.stubEnv('LOFT_DIAGNOSTICS_TOKEN_URL', ENDPOINT)
    mocks.showMessageBox.mockReset().mockResolvedValue({ response: 0 })
    mocks.openPath.mockReset().mockResolvedValue('')
    mocks.collect.mockReset().mockReturnValue(bundle)
    mocks.remove.mockReset()
    mocks.status.mockReset().mockReturnValue({ bundleEnabled: true })
    mocks.upload.mockReset().mockResolvedValue({ ticketId: 'TKT-1' })
    handlers = new Map()
    registerDiagnosticsHandlers({ handle: (channel, listener) => handlers.set(channel, listener) })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  })

  it('has no endpoint whatever the build or environment names', () => {
    expect(diagnosticUploadEndpoint(true)).toBeNull()
    vi.stubGlobal('LOFT_BUILD_IDENTITY', undefined)
    expect(diagnosticUploadEndpoint(true)).toBeNull()
    expect(diagnosticUploadEndpoint()).toBeNull()
  })

  it('still creates and opens a review file locally', async () => {
    await expect(invoke('diagnostics:collectBundle', 30)).resolves.toMatchObject({
      bundleSubmissionId: bundle.bundleSubmissionId
    })
    await expect(
      invoke('diagnostics:openBundlePreview', bundle.bundleSubmissionId)
    ).resolves.toBeUndefined()
    expect(mocks.collect).toHaveBeenCalledOnce()
  })

  it('refuses to send a reviewed bundle without asking or touching the network', async () => {
    await invoke('diagnostics:collectBundle', 30)
    await invoke('diagnostics:openBundlePreview', bundle.bundleSubmissionId)
    await expect(invoke('diagnostics:uploadBundle', bundle.bundleSubmissionId)).rejects.toThrow(
      'sending diagnostics is not configured for this build'
    )
    expect(mocks.showMessageBox).not.toHaveBeenCalled()
    expect(mocks.upload).not.toHaveBeenCalled()
  })

  it('refuses to delete a sent bundle', async () => {
    await expect(invoke('diagnostics:deleteBundle', 'ticket_abcdefghijklmnop')).rejects.toThrow(
      'diagnostic upload endpoint is not configured for this build'
    )
    expect(mocks.remove).not.toHaveBeenCalled()
  })

  it('leaves an unpackaged development build to its configured endpoint', () => {
    vi.stubGlobal('LOFT_BUILD_IDENTITY', undefined)
    expect(diagnosticUploadEndpoint(false)).toBe(ENDPOINT)
  })
})
