import { LOFTD_IDLE_TIMEOUT_ENV } from '../loftd-lifecycle/loftd-idle-exit-env'
import { LOFTD_MANAGED_ACTIVATION_ROOT_ENV } from './loftd-managed-launch-env'

/** WSL-host launch marker; SSH guests and WSLg retain their original PATH. */
export const ORCAD_WSL_HOST_ENV = 'AGENT_LOFT_WSL_LOFTD_HOST'

/** Desktop-provided registry ID; guests cannot read it themselves. */
export const LOFTD_WSL_DISTRO_GUID_ENV = 'AGENT_LOFT_WSL_DISTRO_GUID'

/** The AppImage file `orca serve` runs from: loftd's slot has no Electron, so its browser helper launches this. */
export const LOFT_SERVE_APPIMAGE_ENV = 'AGENT_LOFT_SERVE_APPIMAGE'

/**
 * What a client puts in a server's launch env. A user's own `loftd` started from one of the
 * server's shells is not that server, so every pane scrubs these.
 */
export const LOFTD_SERVER_LAUNCH_ENV_KEYS = [
  // Not client-managed.
  LOFTD_MANAGED_ACTIVATION_ROOT_ENV,
  // Keeps the default idle window.
  LOFTD_IDLE_TIMEOUT_ENV,
  // Not a WSL host: no migration capabilities, no /mnt/c refusal, no account-push wait.
  ORCAD_WSL_HOST_ENV,
  LOFTD_WSL_DISTRO_GUID_ENV,
  // A user's own loftd must look up its own installed app.
  LOFT_SERVE_APPIMAGE_ENV
] as const
