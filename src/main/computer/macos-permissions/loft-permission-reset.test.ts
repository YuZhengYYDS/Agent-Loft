import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { BUNDLE_ID } from '../../../shared/loft-build'
import { resetComputerUsePermissions } from './macos-computer-use-permissions'

const mock = vi.hoisted(() => ({
  realpath: vi.fn(),
  run: vi.fn(),
  resolve: vi.fn(),
  identity: vi.fn(),
  reset: vi.fn(),
  invalidate: vi.fn()
}))
vi.mock('node:fs/promises', () => ({ realpath: mock.realpath }))
vi.mock('@agent-loft/process-host', () => ({ runProcess: mock.run }))
vi.mock('../computer-team-policy', () => ({ assertTeamAllowsComputerUse: vi.fn() }))
vi.mock('../../startup/quit/host-shutdown-state', () => ({ isHostShuttingDown: () => false }))
vi.mock('../macos-native/macos-native-provider-paths', () => ({
  resolveMacOSComputerUseAppPath: mock.resolve
}))
vi.mock('../../macos-permissions/macos-tcc-reset', () => ({
  readMacosBundleId: mock.identity,
  resetMacosTccPermission: mock.reset
}))
vi.mock('./macos-computer-use-permission-status', () => ({
  resolveComputerUseHelperUnavailableReason: () => null
}))
vi.mock('./macos-computer-use-permission-status-gate', () => ({
  computerUsePermissionStatusGate: { invalidate: mock.invalidate, read: async () => ({}) }
}))

const host = '/fixture/Agent Loft.app'
const helper = `${host}/Contents/Resources/Agent Loft Computer Use.app`
const program = `${helper}/Contents/MacOS/agent-loft-computer-use`
const id = `${BUNDLE_ID}.computer-use`
const other = BUNDLE_ID.endsWith('.trial')
  ? 'com.yuzheng.agentloft.studio'
  : 'com.yuzheng.agentloft.studio.trial'

beforeEach(() => {
  vi.resetAllMocks()
  mock.resolve.mockReturnValue(helper)
  mock.realpath.mockImplementation(async (path: string) =>
    path === process.execPath ? `${host}/Contents/MacOS/Agent Loft` : path
  )
  mock.identity.mockImplementation(async (path: string) => (path === host ? BUNDLE_ID : id))
  mock.run.mockResolvedValue({ code: 0 })
  mock.reset.mockResolvedValue({ ok: true })
})
afterEach(() => {
  vi.restoreAllMocks()
})

it('closes setup windows through this host’s nested executable and resets only its ID', async () => {
  await Promise.all([resetComputerUsePermissions(), resetComputerUsePermissions()])
  expect(mock.run.mock.calls).toEqual([
    [{ program, args: ['--close-setup-windows', BUNDLE_ID], timeoutMs: 10_000 }]
  ])
  expect(mock.reset.mock.calls).toEqual([
    ['Accessibility', id],
    ['ScreenCapture', id]
  ])
  expect(mock.invalidate).toHaveBeenCalledTimes(1)
})

it.each([
  [other, id],
  [BUNDLE_ID, `${other}.computer-use`],
  [BUNDLE_ID, `${id}.fake`],
  [BUNDLE_ID, null]
])('rejects mismatched host %s or helper %s', async (hostID, helperID) => {
  mock.identity.mockResolvedValueOnce(hostID).mockResolvedValueOnce(helperID)
  await expect(resetComputerUsePermissions()).rejects.toThrow('identity')
  expect(mock.run).not.toHaveBeenCalled()
  expect(mock.reset).not.toHaveBeenCalled()
})

it('rejects a different installation', async () => {
  mock.resolve.mockReturnValue(`/other${helper}`)
  await expect(resetComputerUsePermissions()).rejects.toThrow('identity')
  expect(mock.run).not.toHaveBeenCalled()
  expect(mock.reset).not.toHaveBeenCalled()
})

it.each([helper, program])('rejects redirected path %s', async (redirect) => {
  mock.realpath.mockImplementation(async (path: string) => {
    if (path === process.execPath) {
      return `${host}/Contents/MacOS/Agent Loft`
    }
    return path === redirect ? `/other${path}` : path
  })
  await expect(resetComputerUsePermissions()).rejects.toThrow('identity')
  expect(mock.run).not.toHaveBeenCalled()
  expect(mock.reset).not.toHaveBeenCalled()
})

it('stops before reset if cleanup fails', async () => {
  mock.run.mockResolvedValue({ code: 1 })
  await expect(resetComputerUsePermissions()).rejects.toThrow('Could not close')
  expect(mock.reset).not.toHaveBeenCalled()
})
