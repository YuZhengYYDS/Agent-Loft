/** Use the managed SSH repair gate for refused WSL enrollment: serialize, cap attempts and require the pinned host key. Read new offers inside the local distro. */
import { resolveEnvironment } from '../../../shared/remote-runtime/host-store/runtime-environment-store'
import {
  findWslHostDeployment,
  refreshWslHostPairing
} from '../../../shared/remote-runtime/host-store/runtime-environment-wsl-host-store'
import type { KnownRuntimeEnvironment } from '../../../shared/remote-runtime/host-catalog/runtime-environments'
import { readActiveManagedLoftdReadiness } from '../../managed-server/lifecycle/loftd-managed-bound-port'
import {
  ManagedLoftdPairingRepairs,
  type ManagedLoftdPairingRepairDeps
} from '../../managed-server/lifecycle/loftd-managed-pairing-repair'

import { LoftdManagedPairingRepairFailedError } from '../../managed-server/lifecycle/loftd-managed-pairing-repair-failure'
import { notifyManagedLoftdPairingRepaired } from '../../managed-server/lifecycle/loftd-managed-pairing-repaired-listener'
import type { WslLoftdHostTarget } from './wsl-loftd-host-target'
import { type WslLoftdHostTransport, createWslLoftdHostTransport } from './wsl-loftd-host-transport'
import type { WslLoftdPairingRecovery } from './wsl-loftd-pairing-identity'

type WslLoftdHostAccess = { target: WslLoftdHostTarget; connection: WslLoftdHostTransport }

export function liveWslLoftdPairingRepairDeps(
  userDataPath: string
): ManagedLoftdPairingRepairDeps<WslLoftdHostAccess> {
  const record = async (environmentId: string) => {
    const found = await findWslHostDeployment(userDataPath, environmentId)
    if (!found) {
      throw new LoftdManagedPairingRepairFailedError('this server is not a WSL host')
    }
    return found
  }
  return {
    resolve: async (environmentId) => await resolveEnvironment(userDataPath, environmentId),
    connect: async (environment: KnownRuntimeEnvironment) => {
      const target: WslLoftdHostTarget = {
        kind: 'wsl',
        id: environment.id,
        distro: (await record(environment.id)).distro,
        label: environment.name
      }
      return { target, connection: createWslLoftdHostTransport({ target }) }
    },
    readReadiness: async (access) => {
      try {
        return await readActiveManagedLoftdReadiness(access)
      } finally {
        access.connection.dispose()
      }
    },
    ports: async (environment) => {
      const found = await findWslHostDeployment(userDataPath, environment.id)
      return found ? { localPort: found.localPort, remotePort: found.remotePort } : null
    },
    refresh: async (environmentId, pairingCode) => {
      const { localPort, remotePort } = await record(environmentId)
      return (
        await refreshWslHostPairing(userDataPath, environmentId, {
          pairingCode,
          localPort,
          remotePort
        })
      ).environment
    },
    repaired: notifyManagedLoftdPairingRepaired,
    now: Date.now
  }
}

/** One gate per desktop, so the cap and a standing failure hold across every WSL connect. */
export function createWslLoftdPairingRecovery(
  userDataPath: string,
  deps: ManagedLoftdPairingRepairDeps<WslLoftdHostAccess> = liveWslLoftdPairingRepairDeps(
    userDataPath
  )
): Omit<WslLoftdPairingRecovery, 'environmentId'> {
  return { repairs: new ManagedLoftdPairingRepairs(deps), resolve: deps.resolve }
}
