import { formatDeviceKeyFingerprint } from '../runtime/rpc/server/pairing/device-key-fingerprint'
import { usesLegacyE2EE } from '../runtime/rpc/server/pairing/device-sighting'
import { ipcMain, type IpcMainInvokeEvent } from 'electron'
import type { IpcHandleRegistrar } from './lazy-ipc-handle-group'
import type { RuntimeAccessGrant } from '../../shared/remote-runtime/host-catalog/runtime-access-grants'
import type { RuntimePairingReach } from '../../shared/remote-runtime/pairing/runtime-pairing-reach'
import {
  isPairedMobileDevice,
  isSupersededMobileTokenRow,
  type DeviceEntry
} from '../runtime/rpc/server/pairing/device-entry'
import { requestRuntimePairingOffer } from '../runtime/rpc/server/pairing/pairing-offer-requests'
import {
  getPairingNetworkInterfaces,
  type DefaultRouteInterfaceLookup,
  type NetworkInterface
} from '../runtime/rpc/server/pairing/network/pairing-network-interfaces'
import type { LoftRuntimeRpcServer } from '../runtime/rpc/server/runtime-rpc'
import { usesOlderPairingMethod } from '../runtime/rpc/server/pairing/pairing-ticket-exchange'
import { RUNTIME_PAIRING_OFFER_TTL_MS } from '../runtime/rpc/server/pairing/pairing-offer-expiry'
import { getWindowsDefaultRouteInterfaceNames } from '../runtime/rpc/server/pairing/network/windows-default-route-interfaces'

function toRuntimeAccessGrant(
  device: DeviceEntry,
  devices: readonly DeviceEntry[]
): RuntimeAccessGrant {
  return {
    deviceId: device.deviceId,
    name: device.name,
    createdAt: device.pairedAt,
    lastSeenAt: device.lastSeenAt > 0 ? device.lastSeenAt : null,
    usesLegacyEncryption: usesLegacyE2EE(device),
    ...(usesOlderPairingMethod(device, devices) ? { olderPairingMethod: true as const } : {})
  }
}

export type MobileHandlerDependencies = {
  consumePendingUnpairedDeviceAuthFailure?: (webContentsId: number) => boolean
  getDefaultRouteInterfaceNames?: DefaultRouteInterfaceLookup
}

export function registerMobileHandlers(
  rpcServer: LoftRuntimeRpcServer,
  dependencies: MobileHandlerDependencies = {},
  ipc: IpcHandleRegistrar = ipcMain
): void {
  const getDefaultRouteInterfaceNames =
    dependencies.getDefaultRouteInterfaceNames ?? getWindowsDefaultRouteInterfaceNames
  ipc.handle(
    'mobile:listNetworkInterfaces',
    async (): Promise<{ interfaces: NetworkInterface[] }> => ({
      interfaces: await getPairingNetworkInterfaces(
        rpcServer.getNetworkExposureBindHost(),
        getDefaultRouteInterfaceNames
      )
    })
  )

  ipc.handle(
    'mobile:getRuntimePairingUrl',
    async (_event, args?: { address?: string; rotate?: boolean; reach?: RuntimePairingReach }) => {
      const direct = await requestRuntimePairingOffer(
        rpcServer,
        {
          address: args?.address,
          rotate: args?.rotate,
          reach: args?.reach,
          offerTtlMs: RUNTIME_PAIRING_OFFER_TTL_MS
        },
        getDefaultRouteInterfaceNames
      )
      const offer = direct.available ? await rpcServer.withTestRelayInvite(direct) : direct
      if (!offer.available) {
        // Preserve actionable widening failure guidance rather than generic unavailability.
        return offer.reason === 'network_exposure_failed'
          ? { available: false as const, reason: offer.reason, guidance: offer.guidance }
          : { available: false as const }
      }

      return {
        available: true as const,
        pairingUrl: offer.pairingUrl,
        webClientUrl: offer.webClientUrl,
        endpoint: offer.endpoint,
        deviceId: offer.deviceId,
        expiresAt: offer.offerExpiresAt
      }
    }
  )

  ipc.handle('mobile:listDevices', () => {
    const registry = rpcServer.getDeviceRegistry()
    if (!registry) {
      return { devices: [] }
    }
    const all = registry.listDevices()
    return {
      devices: all
        .filter((d) => isPairedMobileDevice(d) && !isSupersededMobileTokenRow(d, all))
        .map((d) => {
          const keyFingerprint = formatDeviceKeyFingerprint(d.devicePublicKeyB64)
          return {
            deviceId: d.deviceId,
            name: d.name,
            pairedAt: d.pairedAt,
            lastSeenAt: d.lastSeenAt,
            usesLegacyEncryption: usesLegacyE2EE(d),
            ...(usesOlderPairingMethod(d, all) ? { olderPairingMethod: true as const } : {}),
            ...(keyFingerprint ? { keyFingerprint } : {})
          }
        })
    }
  })

  ipc.handle('mobile:listRuntimeAccessGrants', () => {
    const registry = rpcServer.getDeviceRegistry()
    if (!registry) {
      return { grants: [] }
    }
    // Runtime links are bearer credentials immediately, so unconnected grants must remain revocable.
    const all = registry.listDevices({ fresh: true })
    return {
      grants: all
        // A relayed client's child is its desktop's to manage, and goes with that desktop's grant.
        .filter((d) => d.scope === 'runtime' && d.parentDeviceId === undefined)
        .sort((a, b) => b.pairedAt - a.pairedAt)
        .map((d) => toRuntimeAccessGrant(d, all))
    }
  })

  ipc.handle('mobile:revokeDevice', async (_event, args: { deviceId: string }) => {
    const registry = rpcServer.getDeviceRegistry()
    if (!registry) {
      return { revoked: false }
    }
    const revoked = await rpcServer.revokeMobileDevice(args.deviceId)
    if (
      !revoked &&
      registry.isReadable() &&
      !registry.listDevices({ fresh: true }).some((device) => device.deviceId === args.deviceId)
    ) {
      return { revoked: false, alreadyRevoked: true }
    }
    return { revoked }
  })

  ipc.handle('mobile:revokeRuntimeAccess', (_event, args: { deviceId: string }) => {
    const registry = rpcServer.getDeviceRegistry()
    if (!registry) {
      return { revoked: false }
    }
    const revoked = rpcServer.revokeRuntimeAccess(args.deviceId)
    if (
      !revoked &&
      registry.isReadable() &&
      !registry.listDevices({ fresh: true }).some((device) => device.deviceId === args.deviceId)
    ) {
      return { revoked: false, alreadyRevoked: true }
    }
    return { revoked }
  })

  if (ipc === ipcMain) {
    ipc.handle('mobile:consumePendingUnpairedDeviceAuthFailure', (event) => {
      if (!isWindowRenderer(event)) {
        return false
      }
      return dependencies.consumePendingUnpairedDeviceAuthFailure?.(event.sender.id) ?? false
    })
  }
}

function isWindowRenderer(event: IpcMainInvokeEvent): boolean {
  return !event.sender.isDestroyed() && event.sender.getType() === 'window'
}
