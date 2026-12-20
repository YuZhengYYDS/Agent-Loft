/** C7 supplies visible demand; these production probes serve the WSL liveness supervisor. */
import {
  probeThenWatchWslLoftdBridges,
  type WslLoftdBridgeActivity
} from './wsl-loftd-bridge-activity'
import { pairedRuntimeConnectionFromOffer } from '../../../shared/remote-runtime/pairing/paired-runtime-connection'
import { parsePairingCode } from '../../../shared/remote-runtime/pairing/pairing'
import {
  type LoftdTerminalCensus,
  UNVERIFIABLE_LOFTD_TERMINAL_CENSUS
} from '../../../shared/remote-runtime/loftd-lifecycle/loftd-terminal-census'
import { requestLoftdTerminalCensus } from '../../managed-server/lifecycle/loftd-terminal-census-client'
import { subscribeSystemPowerLifecycle } from '../../power/system-power-lifecycle'
import {
  deferUntilWslDistroRunning,
  readSettledConfirmedRunningWslDistros
} from '../discovery/wsl-background-distro-gate'
import { readWslLoftdLivenessRunning } from './wsl-loftd-liveness-running-read'
import type { WslDistroHolder } from '../discovery/wsl-distro-holder-types'
import { readWslGuestIdentity } from '../execution/wsl-guest-process-identity'
import type { WslLoftdConnection } from './wsl-loftd-connection-types'
import type { WslLoftdConnectionManager } from './wsl-loftd-connection'
import { defaultWslLoftdEnvironmentId } from './wsl-loftd-deploy'
import { requireConfirmedRunning } from './wsl-loftd-connection-errors'
import { WslLoftdLivenessSupervisor } from './wsl-loftd-liveness-supervisor'
import { createWslLoftdHostTransport } from './wsl-loftd-host-transport'
import { openWslLoftdWatch } from './wsl-loftd-watch'
import { isWslHostIdleStopped } from '../host-lifecycle/wsl-host-idle-stop'

function transportFor(distro: string, environmentId = defaultWslLoftdEnvironmentId(distro)) {
  return createWslLoftdHostTransport({
    target: { kind: 'wsl', id: environmentId, distro, label: distro }
  })
}

/** Every session counts (activation time 0): liveness asks how many survived, not how new. */
function collectWslLoftdCensus(connection: WslLoftdConnection): Promise<LoftdTerminalCensus> {
  const offer = parsePairingCode(connection.pairingOffer)
  return offer
    ? requestLoftdTerminalCensus(pairedRuntimeConnectionFromOffer(offer), 0)
    : Promise.resolve(UNVERIFIABLE_LOFTD_TERMINAL_CENSUS)
}

export function createWslLoftdLivenessSupervisor(options: {
  manager: WslLoftdConnectionManager
  bridgeActivity: WslLoftdBridgeActivity
  holder: WslDistroHolder
  hasUserVisibleWork: (distro: string) => boolean | Promise<boolean>
}): WslLoftdLivenessSupervisor {
  return new WslLoftdLivenessSupervisor({
    manager: options.manager,
    readRunning: readWslLoftdLivenessRunning,
    readIdentity: (distro, loftdPid) => readWslGuestIdentity(transportFor(distro), loftdPid),
    openWatch: (connection) =>
      probeThenWatchWslLoftdBridges(
        () =>
          openWslLoftdWatch(
            transportFor(connection.distro, connection.environmentId),
            connection.remotePort
          ),
        options.bridgeActivity,
        connection.environmentId
      ),
    collectCensus: collectWslLoftdCensus,
    hasUserVisibleWork: options.hasUserVisibleWork,
    // Registered hosts use the default id; the idle-stop close lands before the exit's settle ends.
    wasIdleStopped: (distro) => isWslHostIdleStopped(defaultWslLoftdEnvironmentId(distro)),
    deferUntilRunning: deferUntilWslDistroRunning,
    requireRunning: async (distro) =>
      requireConfirmedRunning(await readSettledConfirmedRunningWslDistros(distro), distro),
    // Liveness is background work: the holder may re-spawn only into a distro that runs (E9).
    ensureHolder: (distro) =>
      options.holder.ensureHeld(distro, {
        requireRunning: async () =>
          requireConfirmedRunning(await readSettledConfirmedRunningWslDistros(distro), distro)
      }),
    subscribePower: subscribeSystemPowerLifecycle
  })
}
