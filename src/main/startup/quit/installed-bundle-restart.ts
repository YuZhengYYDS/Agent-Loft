import { recordDurableCrashBreadcrumb } from '../../crash-reporting/breadcrumbs/durable-crash-breadcrumb'
import {
  isNativeUpdateInstallUnderWay,
  isQuittingForUpdate
} from '../../updater/updater-service-slot'
import { isSystemSessionEnding } from '../../crash-reporting/process-exits/expected-teardown-state'
import { mainProcessState as state } from '../main-process-state'
import { createInstalledBundleRestartGate } from './installed-bundle-restart-gate'
import { checkInstalledBundleReplaced } from './installed-bundle-replacement'
import { offerQuitForReplacedBundle } from '../../worker-threads/replaced-bundle-starts'

export function isQuittingOrUpdating(): boolean {
  return (
    state.isQuitting ||
    isQuittingForUpdate() ||
    isNativeUpdateInstallUnderWay() ||
    isSystemSessionEnding()
  )
}

export const installedBundleRestart = createInstalledBundleRestartGate({
  isInstalledBundleReplaced: checkInstalledBundleReplaced,
  isQuitting: isQuittingOrUpdating,
  offerQuit: offerQuitForReplacedBundle,
  recordRendererExitBreadcrumb: () =>
    recordDurableCrashBreadcrumb('renderer_gone_installed_bundle_replaced')
})
