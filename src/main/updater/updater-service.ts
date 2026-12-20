import { app, type BrowserWindow } from 'electron'
import { join } from 'node:path'
import { BUNDLE_ID, PRODUCT_VERSION } from '../../shared/loft-build'
import { getMainE2EConfig } from '../startup/testing/e2e-config'
import { ReleaseChecks } from './loft-releases'
import type {
  InstallReadiness,
  LinuxPackageInstallInstructions,
  QuitAndInstallAdmission,
  UpdateCheckOptions,
  UpdateStatus
} from '../../shared/updater/update-status-types'
import type {
  RemoteServerUpdateInstallOptions,
  RemoteServerUpdateInstallResult,
  RemoteServerUpdaterSnapshot,
  RemoteServerUpdateSupport
} from '../../shared/remote-runtime/host-catalog/remote-server-update'
import type { ReleaseBuild, ReleaseChannel } from '../../shared/updater/release-channel'
import type { ReleaseBuildListOptions } from './releases/updater-release-build-cache'
import { UpdaterSetup, type UpdaterSetupOptions } from './lifecycle/updater-setup'
import type { UpdateInstallMode } from './lifecycle/updater-state'
import { setDesktopReportUpdateStatus } from '../loft-profiles/cloud-auth/desktop-client-report'
import { registerUpdaterService } from './updater-service-slot'

// An upstream release would replace this application, including its profile and office integration.
class AgentLoftUpdater extends UpdaterSetup {
  private notices?: ReleaseChecks

  override setupAutoUpdater(window: BrowserWindow | null, opts?: UpdaterSetupOptions): void {
    this.getMainWindow = opts?.getMainWindow ?? (() => window)
    this.updateInstallMode = opts?.installMode ?? 'interactive'
    if (
      this.notices ||
      !window ||
      !app.isPackaged ||
      process.platform !== 'darwin' ||
      (BUNDLE_ID as string) !== 'com.yuzheng.agentloft.studio' ||
      app.getPath('userData') !== join(app.getPath('appData'), 'Agent Loft') ||
      getMainE2EConfig().userDataDir ||
      (process.env.AGENT_LOFT_E2E_HEADLESS ?? process.env.ORCA_E2E_HEADLESS) === '1'
    ) {
      return
    }
    this.notices = new ReleaseChecks(
      PRODUCT_VERSION,
      (loftTag) => {
        // Deliberately outside the installable update state machine.
        this.currentStatus = loftTag ? { state: 'idle', loftTag } : { state: 'idle' }
        this.sendToMainWindow('updater:status', this.currentStatus)
      },
      (time) => opts?.setLastUpdateCheckAt?.(time)
    )
    app.once('will-quit', () => this.notices?.stop())
    this.notices.start(opts?.getLastUpdateCheckAt?.())
  }

  override checkForUpdatesFromMenu(): void {
    void this.notices?.check()
  }

  override checkForUpdates(): void {
    this.checkForUpdatesFromMenu()
  }

  override downloadUpdate(): void {
    this.checkForUpdatesFromMenu()
  }

  override quitAndInstall(): QuitAndInstallAdmission {
    return { accepted: false, reason: 'unsupported-install' }
  }

  override listAvailableReleaseBuilds(): Promise<ReleaseBuild[]> {
    return Promise.resolve([])
  }
}

const updater: UpdaterSetup = new AgentLoftUpdater()
setDesktopReportUpdateStatus(() => updater.getUpdateStatus())
registerUpdaterService({
  getUpdateStatus: () => updater.getUpdateStatus(),
  isQuittingForUpdate: () => updater.isQuittingForUpdate(),
  isNativeUpdateInstallUnderWay: () => updater.isNativeUpdateInstallUnderWay(),
  applyTeamPolicyBeforeQuit: () => updater.applyTeamPolicyBeforeQuit(),
  applyAutomaticUpdatesSetting: () => updater.applyAutomaticUpdatesSetting()
})

export function resolveUpdateInstallMode(isServeMode: boolean): UpdateInstallMode {
  return updater.resolveUpdateInstallMode(isServeMode)
}

export function getUpdateStatus(): UpdateStatus {
  return updater.getUpdateStatus()
}

export function getRemoteServerUpdateSupport(): RemoteServerUpdateSupport {
  return updater.getRemoteServerUpdateSupport()
}

export function getRemoteServerUpdaterSnapshot(runtimeId: string): RemoteServerUpdaterSnapshot {
  return updater.getRemoteServerUpdaterSnapshot(runtimeId)
}

export function checkForRemoteServerUpdate(
  runtimeId: string,
  options?: UpdateCheckOptions
): RemoteServerUpdaterSnapshot {
  return updater.checkForRemoteServerUpdate(runtimeId, options)
}

export function downloadRemoteServerUpdate(runtimeId: string): RemoteServerUpdaterSnapshot {
  return updater.downloadRemoteServerUpdate(runtimeId)
}

export function installRemoteServerUpdate(
  runtimeId: string,
  options?: RemoteServerUpdateInstallOptions
): RemoteServerUpdateInstallResult {
  return updater.installRemoteServerUpdate(runtimeId, options)
}

export function checkForUpdates(): void {
  updater.checkForUpdates()
}

export function checkForUpdatesFromMenu(options?: UpdateCheckOptions): void {
  updater.checkForUpdatesFromMenu(options)
}

export function applyAutomaticUpdatesSetting(): void {
  updater.applyAutomaticUpdatesSetting()
}

export function downloadUpdate(): void {
  updater.downloadUpdate()
}

export function quitAndInstall(): QuitAndInstallAdmission {
  return updater.quitAndInstall('manual')
}

export function getInstallReadiness(expectedVersion?: string): InstallReadiness {
  return updater.getInstallReadiness(expectedVersion)
}

export function snoozeRequiredUpdate(): Promise<void> {
  return updater.snoozeRequiredUpdate()
}

export function isQuittingForUpdate(): boolean {
  return updater.isQuittingForUpdate()
}

export function isNativeUpdateInstallUnderWay(): boolean {
  return updater.isNativeUpdateInstallUnderWay()
}

export function applyTeamPolicyBeforeQuit(): void {
  updater.applyTeamPolicyBeforeQuit()
}

export async function getLinuxPackageInstallInstructions(): Promise<LinuxPackageInstallInstructions> {
  return updater.getLinuxPackageInstallInstructions()
}

export async function showLinuxPackage(): Promise<void> {
  return updater.showLinuxPackage()
}

export async function listAvailableReleaseBuilds(
  channel: ReleaseChannel,
  options?: ReleaseBuildListOptions
): Promise<ReleaseBuild[]> {
  return updater.listAvailableReleaseBuilds(channel, options)
}

export function dismissNudge(): void {
  updater.dismissNudge()
}

export function dismissAvailableUpdate(): void {
  updater.dismissAvailableUpdate()
}

export function setupAutoUpdater(
  mainWindow: BrowserWindow | null,
  opts?: UpdaterSetupOptions
): void {
  updater.setupAutoUpdater(mainWindow, opts)
}
