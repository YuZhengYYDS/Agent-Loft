import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { computerUseErrorRecoveryData } from '../../../shared/computer/computer-use-error-recovery'
import { openComputerUsePermissions } from './macos-computer-use-permissions'
import { getComputerUsePermissionStatus } from './macos-computer-use-permission-status'

const mock = vi.hoisted(() => ({
  run: vi.fn(),
  spawn: vi.fn(),
  reset: vi.fn(),
  close: vi.fn()
}))
vi.mock('node:child_process', () => ({ spawn: mock.spawn }))
vi.mock('@agent-loft/process-host', () => ({ runProcess: mock.run }))
vi.mock('../computer-team-policy', () => ({ assertTeamAllowsComputerUse: vi.fn() }))
vi.mock('../../startup/quit/host-shutdown-state', () => ({ isHostShuttingDown: () => false }))
vi.mock('../macos-native/macos-native-provider-paths', () => ({
  resolveMacOSComputerUseAppPath: () => '/fixture.app',
  resolveMacOSComputerUseExecutablePath: () => '/fixture'
}))
vi.mock('../../macos-permissions/macos-tcc-reset', () => ({ resetMacosTccPermission: mock.reset }))
vi.mock('./loft-setup-windows', () => ({
  COMPUTER_USE_BUNDLE_ID: 'fixture',
  closeExistingPermissionHelpers: mock.close
}))
vi.mock('./macos-computer-use-permission-status-gate', () => ({
  computerUsePermissionStatusGate: {
    read: async () => getComputerUsePermissionStatus()
  }
}))

const ok = { accessibility: 'granted', screenshots: 'granted', sessionLocked: false }
function status(value: unknown): void {
  mock.run.mockResolvedValue({ code: 0, stdout: JSON.stringify(value) })
}
beforeEach(() => {
  vi.resetAllMocks()
  mock.spawn.mockReturnValue({ unref: vi.fn() })
  status(ok)
})
afterEach(() => {
  vi.useRealTimers()
  expect(mock.reset).not.toHaveBeenCalled()
})

it('does not open setup for the complete set', async () => {
  expect((await openComputerUsePermissions()).launchedHelper).toBe(false)
  expect(mock.spawn).not.toHaveBeenCalled()
})
it.each(['accessibility', 'screenshots'] as const)('skips a granted %s even for IPC', async (id) => {
  status({ ...ok, accessibility: 'not-granted', screenshots: 'not-granted', [id]: 'granted' })
  const result = await openComputerUsePermissions(id, { skipGranted: false })
  expect(result.launchedHelper).toBe(false)
  expect(result.nextStep).toBeNull()
  expect(mock.spawn).not.toHaveBeenCalled()
  expect(mock.close).not.toHaveBeenCalled()
})
it.each([{}, { ...ok, screenshots: 'unknown' }, { ...ok, sessionLocked: true }])(
  'rejects uncertain status %j without starting setup',
  async (value) => {
    status(value)
    await expect(openComputerUsePermissions('screenshots')).rejects.toThrow()
    expect(mock.spawn).not.toHaveBeenCalled()
    expect(mock.close).not.toHaveBeenCalled()
  }
)
it('probes read-only, opens a missing grant explicitly once, and never replays cancellation', async () => {
  vi.useFakeTimers()
  status({ ...ok, screenshots: 'not-granted' })
  await getComputerUsePermissionStatus()
  expect(mock.run.mock.calls[0][0].args).toEqual(['--permission-status'])
  expect(mock.spawn).not.toHaveBeenCalled()
  expect((await openComputerUsePermissions('screenshots')).launchedHelper).toBe(true)
  expect(mock.spawn.mock.calls[0][1]).toEqual(['-n', '/fixture.app', '--args', '--permission', 'screenshots'])
  await expect(openComputerUsePermissions('screenshots')).rejects.toThrow('just requested')
  await vi.advanceTimersByTimeAsync(30_000)
  expect(mock.spawn).toHaveBeenCalledTimes(1)
  expect(mock.close).toHaveBeenCalledTimes(1)
})
it.each(['computer-use agent peer is not authorized', 'invalid computer-use agent token'])(
  'reports authentication failure without a permission command for %s',
  (message) => {
    const steps = computerUseErrorRecoveryData('permission_denied', message)?.nextSteps.join(' ')
    expect(steps).toContain('authentication failed')
    expect(steps).not.toContain('computer permissions')
  }
)

it('keeps provider authentication failures intact and removes stale setup advice', async () => {
  const { macOSProviderErrorMessage } = await import('../macos-native/macos-native-provider-contract')
  const peer = 'computer-use agent peer is not authorized'
  expect(macOSProviderErrorMessage(peer)).toBe(peer)
  const stale = 'macOS Accessibility may need Agent Loft Computer Use toggled off and on again in System Settings.'
  expect(macOSProviderErrorMessage(stale)).not.toContain('toggled')
})
