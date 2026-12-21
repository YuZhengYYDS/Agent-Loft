import type { LoftdManagedRestartResult } from '../../../shared/remote-runtime/loftd-lifecycle/loftd-managed-runtime'
import {
  loftdLaunchSshSessionProbeCommand,
  parseLoftdLaunchSshSession,
  recordsLoftdLaunchSshSession,
  type LoftdLaunchSshSession
} from '../install/loftd-launch-ssh-session'
import { withManagedLoftdLifecycle } from './loftd-managed-lifecycle'
import {
  managedLoftdInstallDir,
  managedLoftdSlot,
  requireManagedLoftdEnvironment,
  requireManagedLoftdInfrastructure,
  resolveLinkedLoftdContext
} from './loftd-managed-runtime-context'
import { resolveLoftdRemoteContext } from '../install/loftd-remote-context'

import { rebuildLoftdManagedTunnel } from './loftd-managed-tunnel'
import { wakeStoppedManagedLoftd } from './loftd-managed-wake'
import { loftdSlotDir } from '../activation/loftd-recovery-slot'
import { execLoftdRemote } from '../install/loftd-remote-runtime-control'
import { collectManagedTerminalCensus } from './loftd-terminal-census-client'
import { updateTerminalCounts } from '../activation/loftd-fenced-stop'
import { stopIdleLoftdForRestart } from './loftd-idle-restart-stop'
import { englishTranslate } from '../../../shared/i18n/english-translate'
import { getRuntimeDesktopSurface } from '../../runtime/construction/runtime-desktop-surface'

export async function readManagedLoftdLaunchSshSession(
  userDataPath: string,
  environmentId: string
): Promise<LoftdLaunchSshSession> {
  const { deployment } = await requireManagedLoftdEnvironment(userDataPath, environmentId)
  const { connectionManager, targetStore } = requireManagedLoftdInfrastructure()
  const target = targetStore.getTarget(deployment.sshTargetId)
  // Background checks must not reconnect hosts the user left.
  const connection =
    target && connectionManager.getState(target.id)?.status === 'connected'
      ? (connectionManager.getConnection(target.id) ?? null)
      : null
  if (!target || !connection) {
    return 'unverifiable'
  }
  const context = await resolveLoftdRemoteContext(target, connection)
  if (!recordsLoftdLaunchSshSession(context.host)) {
    return 'not-applicable'
  }
  const active = context.activationRecord.active
  if (!active) {
    return 'not-recorded'
  }
  return parseLoftdLaunchSshSession(
    await execLoftdRemote(
      { conn: context.connection, host: context.host },
      loftdLaunchSshSessionProbeCommand(
        context.host,
        managedLoftdInstallDir(context, active),
        context.userDataDir
      )
    )
  )
}

/** Restart only without terminals: surviving daemons retain the old SSH-session attribution. */
export async function restartManagedLoftdEnvironment(
  userDataPath: string,
  selector: string
): Promise<LoftdManagedRestartResult> {
  return await withManagedLoftdLifecycle(
    userDataPath,
    selector,
    async ({ environment, deployment }) => {
      const context = await resolveLinkedLoftdContext(environment, deployment)
      if (!context.activationRecord.active) {
        const translate = getRuntimeDesktopSurface().translateNotification ?? englishTranslate
        return {
          outcome: 'not-restarted',
          reason: translate(
            'settings.recoverServer.errors.noActivatedServer',
            'This host has no activated Agent Loft server.'
          )
        }
      }
      const counts = updateTerminalCounts((options) =>
        collectManagedTerminalCensus(
          userDataPath,
          environment,
          context.activationRecord,
          undefined,
          options
        )
      )
      // Reject live terminals before waiting for the host lock.
      const census = await counts.countFirst()
      if (census.liveSessions !== 0) {
        return {
          outcome: 'terminals-running',
          liveSessions: census.liveSessions,
          liveRelays: census.liveRelays
        }
      }
      const slot = managedLoftdSlot(context, deployment.remotePort)
      const stopped = await stopIdleLoftdForRestart(slot, counts)
      if (stopped.state === 'terminals-running') {
        return {
          outcome: 'terminals-running',
          liveSessions: stopped.liveSessions,
          liveRelays: stopped.liveRelays
        }
      }
      if (stopped.state === 'kept') {
        return { outcome: 'not-restarted', reason: stopped.reason }
      }
      // Wake even when daemon retirement failed: the stopped server cannot serve clients.
      const wake = await wakeStoppedManagedLoftd(slot)
      if (wake.outcome !== 'started' && wake.outcome !== 'serving') {
        const translate = getRuntimeDesktopSurface().translateNotification ?? englishTranslate
        return {
          outcome: 'not-restarted',
          reason:
            wake.outcome === 'recovery-refused'
              ? wake.reason
              : translate(
                  'settings.recoverServer.errors.stoppedButDidNotStart',
                  'This host’s Agent Loft server stopped but did not start again ({{outcome}}); reconnect to start it.',
                  { outcome: wake.outcome }
                )
        }
      }
      // Restart may bind a different port than the existing forward.
      await rebuildLoftdManagedTunnel(userDataPath, environment.id)
      const dir = loftdSlotDir(slot, stopped.version)
      if (stopped.state === 'daemon-kept') {
        // A retained daemon keeps old attribution, so preserve the warning.
        return { outcome: 'not-restarted', reason: stopped.reason }
      }
      const session = parseLoftdLaunchSshSession(
        await execLoftdRemote(
          slot,
          loftdLaunchSshSessionProbeCommand(slot.host, dir, slot.userDataDir)
        )
      )
      if (session === 'exited') {
        const translate = getRuntimeDesktopSurface().translateNotification ?? englishTranslate
        return {
          outcome: 'not-restarted',
          reason: translate(
            'settings.recoverServer.errors.restartedEndedSshSession',
            'This host’s Agent Loft server restarted, but its terminals still belong to an SSH session that has ended: its terminal daemon was still running, or this connection opens a new SSH session for each command. Turn on SSH connection reuse for this host if it is off, then restart again.'
          )
        }
      }
      return { outcome: 'restarted', environmentId: environment.id }
    }
  )
}
