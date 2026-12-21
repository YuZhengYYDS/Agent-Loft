import { spawn } from 'node:child_process'
import { closeExistingPermissionHelpers, COMPUTER_USE_BUNDLE_ID } from './loft-setup-windows'
import { assertTeamAllowsComputerUse } from '../computer-team-policy'
import { RuntimeClientError } from '../runtime-client-error'
import {
  COMPUTER_ERROR_CODES,
  COMPUTER_SCREEN_LOCKED_MESSAGE
} from '../../../shared/computer/computer-use-runtime-types'
import { isHostShuttingDown } from '../../startup/quit/host-shutdown-state'
import { resetMacosTccPermission } from '../../macos-permissions/macos-tcc-reset'
import { resolveMacOSComputerUseAppPath } from '../macos-native/macos-native-provider-paths'
import { resolveComputerUseHelperUnavailableReason } from './macos-computer-use-permission-status'
import { computerUsePermissionStatusGate } from './macos-computer-use-permission-status-gate'
import type {
  ComputerUsePermissionId,
  ComputerUsePermissionResetResult,
  ComputerUsePermissionSetupResult,
  ComputerUsePermissionStatusResult
} from '../../../shared/computer/computer-use-permissions-types'

// One setup-helper spawn per 5s across every permission, on the monotonic clock; claimed synchronously.
const SETUP_HELPER_LAUNCH_WINDOW_MS = 5_000
type SetupLaunchRequest = { helperAppPath: string; helperArgs: string[] }
type SetupLaunchOutcome = 'launched' | 'cancelled'
let setupLaunchInFlight: Promise<SetupLaunchOutcome> | null = null
let lastLaunchAt = Number.NEGATIVE_INFINITY
// Bumped by reset so Opens still waiting on status never launch afterwards.
let setupGeneration = 0
// Opens that arrive mid-reset wait for it, so reset's helper cleanup can't kill what they open.
let resetInProgress: Promise<ComputerUsePermissionResetResult> | null = null

/** `locale` comes from the desktop caller; loftd and CLI opens leave the helper on its default copy. */
export function openComputerUsePermissions(
  permissionId?: ComputerUsePermissionId,
  options: { locale?: string; skipGranted?: boolean } = {}
): Promise<ComputerUsePermissionSetupResult> {
  return openComputerUsePermissionsAsync(permissionId, options, setupGeneration)
}

function cancelPendingSetupLaunches(): void {
  setupGeneration += 1
}

// Never replay a click after cancellation. Explicit setup can be retried after the floor.
function requestSetupHelperLaunch(request: SetupLaunchRequest): Promise<SetupLaunchOutcome> {
  if (setupLaunchInFlight || performance.now() - lastLaunchAt < SETUP_HELPER_LAUNCH_WINDOW_MS) {
    throw new RuntimeClientError('accessibility_error', 'Computer Use setup was just requested')
  }
  const generation = setupGeneration
  setupLaunchInFlight = Promise.resolve()
    .then(() => launchSetupHelper(request, generation))
    .finally(() => {
      setupLaunchInFlight = null
    })
  return setupLaunchInFlight
}

async function launchSetupHelper(
  request: SetupLaunchRequest,
  generation: number
): Promise<SetupLaunchOutcome> {
  if (isHostShuttingDown()) {
    return 'cancelled'
  }
  assertTeamAllowsComputerUse()
  // Kill and relaunch so a repeated click always brings the helper back to the front.
  await closeExistingPermissionHelpers(request.helperAppPath)
  if (generation !== setupGeneration || isHostShuttingDown()) {
    return 'cancelled'
  }
  assertTeamAllowsComputerUse()
  const helper = spawn(
    '/usr/bin/open',
    ['-n', request.helperAppPath, '--args', ...request.helperArgs],
    { detached: true, stdio: 'ignore' }
  )
  // Measured after the spawn so a slow cleanup can't pull the next spawn inside the window.
  lastLaunchAt = performance.now()
  helper.unref()
  return 'launched'
}

async function openComputerUsePermissionsAsync(
  permissionId: ComputerUsePermissionId | undefined,
  { locale }: { locale?: string; skipGranted?: boolean },
  generation: number
): Promise<ComputerUsePermissionSetupResult> {
  assertTeamAllowsComputerUse()
  if (process.platform !== 'darwin') {
    return {
      platform: process.platform,
      helperAppPath: null,
      permissionId,
      openedSettings: false,
      launchedHelper: false,
      permissions: [
        { id: 'accessibility', status: 'unsupported' },
        { id: 'screenshots', status: 'unsupported' }
      ],
      nextStep: null
    }
  }

  const helperAppPath = resolveMacOSComputerUseAppPath()
  if (!helperAppPath) {
    throw new RuntimeClientError('accessibility_error', 'Agent Loft Computer Use.app was not found')
  }
  // Wait out a reset before reading status, so this Open never sees pre-reset grants.
  while (resetInProgress) {
    await resetInProgress.catch(() => {})
  }
  assertTeamAllowsComputerUse()
  // A second click must not wait behind the probe timer and reopen a dismissed dialog.
  if (setupLaunchInFlight || performance.now() - lastLaunchAt < SETUP_HELPER_LAUNCH_WINDOW_MS) {
    throw new RuntimeClientError('accessibility_error', 'Computer Use setup was just requested')
  }
  const status = await computerUsePermissionStatusGate.read()
  assertTeamAllowsComputerUse()
  if (status.helperUnavailableReason) {
    throw new RuntimeClientError('accessibility_error', status.helperUnavailableReason)
  }
  // Why: behind the lock screen macOS reports Accessibility as untrusted, so setup would open Settings for nothing.
  if (status.sessionLocked) {
    throw new RuntimeClientError(COMPUTER_ERROR_CODES.screen_locked, COMPUTER_SCREEN_LOCKED_MESSAGE)
  }
  const relevant = status.permissions.filter((entry) => !permissionId || entry.id === permissionId)
  if (!relevant.length || relevant.some((entry) => entry.status === 'unsupported')) {
    throw new RuntimeClientError('accessibility_error', 'Unavailable Computer Use permission')
  }
  const nextStep = nextPermissionStep(relevant)
  if (generation !== setupGeneration || isHostShuttingDown()) {
    // An error rather than launchedHelper: false, which clients render as "setup complete".
    throw new RuntimeClientError(
      'accessibility_error',
      'Computer Use setup was cancelled because permissions were reset or Agent Loft is quitting'
    )
  }

  if (!nextStep) {
    return {
      platform: process.platform,
      helperAppPath,
      permissionId,
      openedSettings: false,
      launchedHelper: false,
      permissions: status.permissions,
      nextStep
    }
  }
  const helperArgs = permissionId ? ['--permission', permissionId] : ['--permissions']
  if (locale) {
    // Why: the helper renders permission copy in the app's UI language.
    helperArgs.push('--locale', locale)
  }
  const launch = await requestSetupHelperLaunch({ helperAppPath, helperArgs })
  if (launch === 'cancelled') {
    throw new RuntimeClientError(
      'accessibility_error',
      'Computer Use setup was cancelled because permissions were reset or Agent Loft is quitting'
    )
  }

  return {
    platform: process.platform,
    helperAppPath,
    permissionId,
    openedSettings: permissionId !== undefined,
    launchedHelper: true,
    permissions: status.permissions,
    nextStep
  }
}

export function resetComputerUsePermissions(): Promise<ComputerUsePermissionResetResult> {
  // Every click cancels older Opens, including when joining an active reset.
  cancelPendingSetupLaunches()
  if (resetInProgress) {
    return resetInProgress
  }
  const reset = resetComputerUsePermissionsAsync().finally(() => {
    if (resetInProgress === reset) {
      resetInProgress = null
    }
  })
  resetInProgress = reset
  return reset
}

async function resetComputerUsePermissionsAsync(): Promise<ComputerUsePermissionResetResult> {
  if (process.platform !== 'darwin') {
    return {
      platform: process.platform,
      helperAppPath: null,
      helperUnavailableReason: null,
      bundleId: null,
      permissions: [
        { id: 'accessibility', status: 'unsupported' },
        { id: 'screenshots', status: 'unsupported' }
      ]
    }
  }

  const helperAppPath = resolveMacOSComputerUseAppPath()
  if (!helperAppPath) {
    throw new RuntimeClientError('accessibility_error', 'Agent Loft Computer Use.app was not found')
  }

  const unavailableReason = resolveComputerUseHelperUnavailableReason()
  if (unavailableReason) {
    throw new RuntimeClientError('accessibility_error', unavailableReason)
  }

  const bundleId = COMPUTER_USE_BUNDLE_ID
  await setupLaunchInFlight?.catch(() => {})
  await closeExistingPermissionHelpers(helperAppPath)
  try {
    await resetTccPermission('Accessibility', bundleId)
    await resetTccPermission('ScreenCapture', bundleId)
  } finally {
    // Even a partial reset may have revoked grants; never serve the pre-reset snapshot again.
    computerUsePermissionStatusGate.invalidate()
  }

  return {
    ...(await computerUsePermissionStatusGate.read()),
    bundleId
  }
}

async function resetTccPermission(service: string, bundleId: string): Promise<void> {
  // TCC grants survive uninstall; explicitly reset the helper's stable bundle identity.
  const result = await resetMacosTccPermission(service, bundleId)
  if (!result.ok) {
    throw new RuntimeClientError(
      'accessibility_error',
      `Could not reset ${service}: ${result.detail}`
    )
  }
}

function nextPermissionStep(
  permissions: ComputerUsePermissionStatusResult['permissions']
): string | null {
  const missing = permissions.find((permission) => permission.status !== 'granted')
  if (!missing) {
    return null
  }
  return missing.id === 'accessibility'
    ? 'Check Accessibility for Agent Loft Computer Use.'
    : 'Check Screen Recording for the current Agent Loft installation.'
}
