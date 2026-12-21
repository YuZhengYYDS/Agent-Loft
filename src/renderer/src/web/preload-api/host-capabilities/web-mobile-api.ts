import type { PreloadApi } from '../../../../../preload/api-types'
import {
  PAIRED_DESKTOP_LIST_MOBILE_METHOD,
  PAIRED_DESKTOP_REVOKE_MOBILE_METHOD,
  type PairedDesktopListMobileResult,
  type PairedDesktopRevokeMobileResult
} from '../../../../../shared/remote-runtime/pairing/paired-desktop-mobile-offer-contract'
import { callRuntimeResult } from '../../runtime/client/web-runtime-calls'
import { noopUnsubscribe } from '../web-storage'

type MobileApi = PreloadApi['mobile']

// Only the phones this browser paired: the server lists a caller's own.
const listDevices: MobileApi['listDevices'] = async () => {
  try {
    const { devices } = await callRuntimeResult<PairedDesktopListMobileResult>(
      PAIRED_DESKTOP_LIST_MOBILE_METHOD
    )
    return { devices: devices.map((device) => ({ ...device, lastSeenAt: device.lastSeenAt ?? 0 })) }
  } catch {
    return { devices: [] }
  }
}

const revokeDevice: MobileApi['revokeDevice'] = async ({ deviceId }) => {
  const { status } = await callRuntimeResult<PairedDesktopRevokeMobileResult>(
    PAIRED_DESKTOP_REVOKE_MOBILE_METHOD,
    { deviceId }
  )
  return status === 'not_found'
    ? { revoked: false, alreadyRevoked: true }
    : { revoked: status === 'revoked' }
}

export function createWebMobileApi(): Partial<PreloadApi> {
  return {
    mobile: {
      listNetworkInterfaces: () => Promise.resolve({ interfaces: [] }),
      getRuntimePairingUrl: () => Promise.resolve({ available: false }),
      listDevices,
      revokeDevice,
      listRuntimeAccessGrants: () => Promise.resolve({ grants: [] }),
      revokeRuntimeAccess: () => Promise.resolve({ revoked: false }),
      onDevicesChanged: () => noopUnsubscribe,
      consumePendingUnpairedDeviceAuthFailure: () => Promise.resolve(false),
      onUnpairedDeviceAuthFailure: () => noopUnsubscribe,
      consumePendingPairingNotifications: () => Promise.resolve([]),
      onPairingNotification: () => noopUnsubscribe
    }
  }
}
