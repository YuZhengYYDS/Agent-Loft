import { ipcRenderer } from 'electron'
import { subscribeToIpc } from '../subscribe-to-ipc'
import type { DesktopPairingNotification } from '../../../shared/remote-runtime/pairing/desktop-pairing-notification'
import type { RuntimePairingReach } from '../../../shared/remote-runtime/pairing/runtime-pairing-reach'
import type { PreloadApi } from '../../api-types'

export const mobileApi = {
  listNetworkInterfaces: (): Promise<{
    interfaces: { name: string; address: string; hasDefaultRoute?: boolean; tunnel?: boolean }[]
  }> => ipcRenderer.invoke('mobile:listNetworkInterfaces'),

  getRuntimePairingUrl: (args?: {
    address?: string
    rotate?: boolean
    // Gate host-wide exposure on the chosen reach: a loopback address may front an SSH tunnel.
    reach?: RuntimePairingReach
  }): Promise<
    | { available: false; reason?: 'network_exposure_failed'; guidance?: string }
    | {
        available: true
        pairingUrl: string
        webClientUrl: string | null
        endpoint: string
        deviceId: string
        expiresAt: number | null
      }
  > => ipcRenderer.invoke('mobile:getRuntimePairingUrl', args),

  listDevices: (): Promise<{
    devices: {
      deviceId: string
      name: string
      pairedAt: number
      lastSeenAt: number
      usesLegacyEncryption?: boolean
      olderPairingMethod?: true
      keyFingerprint?: string
    }[]
  }> => ipcRenderer.invoke('mobile:listDevices'),

  revokeDevice: (args: { deviceId: string }): Promise<{ revoked: boolean }> =>
    ipcRenderer.invoke('mobile:revokeDevice', args),

  listRuntimeAccessGrants: () => ipcRenderer.invoke('mobile:listRuntimeAccessGrants'),

  revokeRuntimeAccess: (args: { deviceId: string }): Promise<{ revoked: boolean }> =>
    ipcRenderer.invoke('mobile:revokeRuntimeAccess', args),

  onDevicesChanged: (callback: () => void): (() => void) => {
    const listener = () => callback()
    return subscribeToIpc('mobile:devicesChanged', listener)
  },

  consumePendingUnpairedDeviceAuthFailure: (): Promise<boolean> =>
    ipcRenderer.invoke('mobile:consumePendingUnpairedDeviceAuthFailure'),

  onUnpairedDeviceAuthFailure: (callback: () => void): (() => void) => {
    const listener = () => callback()
    return subscribeToIpc('mobile:unpairedDeviceAuthFailure', listener)
  },

  consumePendingPairingNotifications: (): Promise<DesktopPairingNotification[]> =>
    ipcRenderer.invoke('mobile:consumePendingPairingNotifications'),

  onPairingNotification: (callback: () => void): (() => void) => {
    const listener = () => callback()
    return subscribeToIpc('mobile:pairingNotification', listener)
  }
} satisfies PreloadApi['mobile']
