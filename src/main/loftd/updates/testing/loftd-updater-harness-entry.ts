// Proof-rig entry only, never built into a release: the server entry plus the updater wiring that
// production startup does not have yet. P12 moves this registration into the real entry.
import process from 'node:process'
import { ORCAD_MANAGED_ACTIVATION_ROOT_ENV } from '../../../../shared/remote-runtime/serve-supervisor/loftd-managed-launch-env'
import { ORCA_SERVE_APPIMAGE_ENV } from '../../../../shared/remote-runtime/serve-supervisor/loftd-server-launch-env'
import { resolveUserDataPath } from '../../host-runtime/loftd-app-paths'
import { setOrcadBeforeStartHook } from '../../serve-startup/loftd-command-startup'
import { configureOrcadRemoteUpdaterForLaunch } from '../loftd-remote-updater-eligibility'

setOrcadBeforeStartHook((launch) =>
  configureOrcadRemoteUpdaterForLaunch(
    {
      platform: process.platform,
      arch: process.arch,
      supervisorOwned: launch.supervisorOwned,
      managed: Boolean(process.env[ORCAD_MANAGED_ACTIVATION_ROOT_ENV]),
      appImage: Boolean(process.env[ORCA_SERVE_APPIMAGE_ENV])
    },
    {
      userDataPath: resolveUserDataPath(),
      installRoot: launch.installRoot,
      getShutdownTrigger: launch.getShutdownTrigger
    }
  )
)
// After the registration: the entry starts the server as it loads.
void import('../../main')
