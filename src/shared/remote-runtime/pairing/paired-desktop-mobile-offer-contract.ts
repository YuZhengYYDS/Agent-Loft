import * as z from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'
import type { MobileRelayMintFailure } from '../relay/mobile-relay-mint-failure'
import type { MobilePairingConnectionMode } from './mobile-pairing-connection-mode'

// Why: a paired desktop or browser lists/revokes the phones it added on a remote or headless host. Only a top-level runtime pairing may call these.
export const PAIRED_DESKTOP_LIST_MOBILE_METHOD = 'pairing.pairedDesktop.listMobile'
export const PAIRED_DESKTOP_REVOKE_MOBILE_METHOD = 'pairing.pairedDesktop.revokeMobile'
export const DESKTOP_OPEN_MOBILE_PAIRING_METHOD = 'desktop.openMobilePairing'

// Older hosts lack these methods; Settings > Mobile gates remote phone pairing on this capability.
export const PAIRED_DESKTOP_MOBILE_OFFER_RUNTIME_CAPABILITY =
  'pairing.paired-desktop-mobile-offers.v1' as const

export const DesktopOpenMobilePairingParamsSchema = lazyZodSchema(() =>
  z.object({ environmentId: z.string().min(1).max(256).optional() }).strict()
)

export const PairedDesktopRevokeMobileParamsSchema = lazyZodSchema(() =>
  z.object({ deviceId: z.string().min(1).max(256) }).strict()
)

export type PairedDesktopMobileOfferResult =
  | {
      available: true
      pairingUrl: string
      deviceId: string
      connectionMode: MobilePairingConnectionMode
      /** False when the host listens only on loopback (Relay-only offer). */
      direct: boolean
      offerExpiresAt: number | null
    }
  | {
      available: false
      reason: string
      guidance: string
      relayFailure?: MobileRelayMintFailure
    }

export type PairedDesktopMobileDevice = {
  deviceId: string
  name: string
  pairedAt: number
  lastSeenAt: number | null
}

export type PairedDesktopListMobileResult = {
  devices: PairedDesktopMobileDevice[]
}

export type PairedDesktopRevokeMobileResult = {
  status: 'revoked' | 'not_found' | 'cleanup_failed'
}

export type PairedDesktopMobileOffersRpcContext = {
  listMobile(): PairedDesktopListMobileResult
  revokeMobile(deviceId: string): PairedDesktopRevokeMobileResult
}
