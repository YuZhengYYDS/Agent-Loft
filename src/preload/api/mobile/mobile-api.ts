import type { DesktopPairingNotification } from '../../../shared/remote-runtime/pairing/desktop-pairing-notification'
import type { RuntimePairingReach } from '../../../shared/remote-runtime/pairing/runtime-pairing-reach'
import type { RuntimeAccessGrant } from '../../../shared/remote-runtime/host-catalog/runtime-access-grants'

export type MobileApi = {
  listNetworkInterfaces: () => Promise<{
    interfaces: { name: string; address: string; hasDefaultRoute?: boolean; tunnel?: boolean }[]
  }>
  getRuntimePairingUrl: (args?: {
    address?: string
    rotate?: boolean
    reach?: RuntimePairingReach
  }) => Promise<
    | {
        available: false
        reason?: 'network_exposure_failed'
        guidance?: string
      }
    | {
        available: true
        pairingUrl: string
        webClientUrl: string | null
        endpoint: string
        deviceId: string
        expiresAt: number | null
      }
  >
  listDevices: () => Promise<{
    devices: {
      deviceId: string
      name: string
      pairedAt: number
      lastSeenAt: number
      usesLegacyEncryption?: boolean
      olderPairingMethod?: true
      keyFingerprint?: string
    }[]
  }>
  revokeDevice: (args: {
    deviceId: string
  }) => Promise<{ revoked: boolean; alreadyRevoked?: boolean }>
  listRuntimeAccessGrants: () => Promise<{ grants: RuntimeAccessGrant[] }>
  revokeRuntimeAccess: (args: {
    deviceId: string
  }) => Promise<{ revoked: boolean; alreadyRevoked?: boolean }>
  /** Fires when a paired phone or runtime grant changes so open lists can refetch. */
  onDevicesChanged: (callback: () => void) => () => void
  consumePendingUnpairedDeviceAuthFailure?: () => Promise<boolean>
  /** Fires (throttled, once per session) when an unpaired phone repeatedly fails direct-transport auth. */
  onUnpairedDeviceAuthFailure?: (callback: () => void) => () => void
  consumePendingPairingNotifications?: () => Promise<DesktopPairingNotification[]>
  /** Fires when a CLI-minted pairing offer is created or a newly paired device connects for the first time. */
  onPairingNotification?: (callback: () => void) => () => void
}
