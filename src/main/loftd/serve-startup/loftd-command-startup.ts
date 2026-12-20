import { startLoftd } from '../host-runtime/loftd-entry'
import process from 'node:process'
import { LOFTD_MANAGED_ACTIVATION_ROOT_ENV } from '../../../shared/remote-runtime/serve-supervisor/loftd-managed-launch-env'
import { LOFT_SERVE_APPIMAGE_ENV } from '../../../shared/remote-runtime/serve-supervisor/loftd-server-launch-env'
import { LOFT_SERVE_SUPERVISED_ENV } from '../../../shared/remote-runtime/serve-supervisor/serve-supervised-terminal-durability'
import { resolveLoftdInstallRoot, resolveUserDataPath } from '../host-runtime/loftd-app-paths'
import { configureLoftdRemoteUpdaterForLaunch } from '../updates/loftd-remote-updater-eligibility'
import { LOFTD_USAGE, parseArgs } from './loftd-command-arguments'
import {
  installLoftdShutdownSignals,
  type LoftdShutdownTrigger
} from '../host-lifecycle/loftd-lifecycle'
import { installLoftdProcessErrorGuards } from '../host-lifecycle/loftd-process-error-guards'
import { installLoftdStopRequestListeners } from '../host-lifecycle/managed-stop/loftd-stop-request-listener'
import { prepareLoftdManagedStop } from '../host-lifecycle/managed-stop/loftd-managed-stop-admission'
import { LOFTD_MANAGED_STOP_PREPARE_DEADLINE_MS } from '../host-lifecycle/managed-stop/loftd-stop-deadlines'
import { stopLoftdAfterStartup } from '../host-lifecycle/loftd-stop-after-startup'
import { takeLoftdSupervisorChannel } from '../host-lifecycle/loftd-supervisor-channel'
import { bindLoftdIdleShutdown } from '../host-lifecycle/idle-exit/loftd-managed-idle-exit-host'

export type LoftdLaunch = {
  /** A supervisor that performs cutovers holds this server's IPC channel. */
  supervisorOwned: boolean
  installRoot: string
  getShutdownTrigger: () => LoftdShutdownTrigger | null
}

const defaultBeforeStart = (launch: LoftdLaunch): Promise<unknown> =>
  configureLoftdRemoteUpdaterForLaunch(
    {
      platform: process.platform,
      arch: process.arch,
      supervisorOwned: launch.supervisorOwned,
      supervised:
        (process.env.AGENT_LOFT_SERVE_SUPERVISED ?? process.env[LOFT_SERVE_SUPERVISED_ENV]) === '1',
      managed: Boolean(
        process.env.AGENT_LOFT_LOFTD_MANAGED_ACTIVATION_ROOT ??
        process.env[LOFTD_MANAGED_ACTIVATION_ROOT_ENV]
      ),
      appImage: Boolean(
        process.env.AGENT_LOFT_SERVE_APPIMAGE ?? process.env[LOFT_SERVE_APPIMAGE_ENV]
      )
    },
    {
      userDataPath: resolveUserDataPath(),
      installRoot: launch.installRoot,
      getShutdownTrigger: launch.getShutdownTrigger
    }
  )

let beforeStart: ((launch: LoftdLaunch) => Promise<unknown>) | null = defaultBeforeStart

/** Runs once before the runtime starts, so RPC never serves without it. */
export function setLoftdBeforeStartHook(hook: typeof beforeStart): void {
  beforeStart = hook
}

export async function main(argv: string[] = process.argv.slice(2)): Promise<void> {
  const options = parseArgs(argv)
  if (options.help) {
    console.log(LOFTD_USAGE)
    return
  }
  // A supervised child must be stoppable by its supervisor before it can take the profile.
  const supervisor = takeLoftdSupervisorChannel()
  if (supervisor.owned && !process.connected) {
    console.error('orcad: the supervisor is already gone; not starting')
    process.exit(1)
  }
  await supervisor.armed().catch((error: unknown) => {
    console.error(`orcad: ${error instanceof Error ? error.message : String(error)}`)
    process.exit(1)
  })
  const installRoot = resolveLoftdInstallRoot()
  let shutdownTrigger: LoftdShutdownTrigger | null = null
  await beforeStart?.({
    supervisorOwned: supervisor.owned,
    installRoot,
    getShutdownTrigger: () => shutdownTrigger
  }).catch((error: unknown) => {
    console.warn('[orcad] A launch hook failed; starting without it', error)
  })
  // Fire-and-forget startup work can reject before its first await completes.
  installLoftdProcessErrorGuards(() => shutdownTrigger)
  const startup = startLoftd(options)
  const requestShutdown = installLoftdShutdownSignals(() => stopLoftdAfterStartup(startup))
  shutdownTrigger = requestShutdown
  const handle = await startup
  // Stop requests must name the runtime/instance established by startup.
  installLoftdStopRequestListeners(
    (managedStop) =>
      requestShutdown(
        'stop request',
        undefined,
        0,
        managedStop
          ? {
              run: (signal) =>
                prepareLoftdManagedStop(managedStop, undefined, undefined, undefined, signal),
              deadlineMs: LOFTD_MANAGED_STOP_PREPARE_DEADLINE_MS
            }
          : undefined
      ),
    {
      installRoot,
      managedStop: handle.managedStop
    }
  )
  bindLoftdIdleShutdown(requestShutdown)
}
