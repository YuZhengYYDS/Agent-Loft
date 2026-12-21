// Whether a bot's Agent Loft Cloud features wait on this window's Agent Loft sign-in.
import { useAppStore } from '@/store'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { useBotHostConnectorStatus } from '@/lib/bot-catalog'
import { loftCloudNeedsSignIn } from '../../../../shared/bots/host-loft-sign-in'
import type { LoftProfileAuthStatus } from '../../../../shared/loft-profiles/loft-profiles'
import {
  LOCAL_EXECUTION_HOST_ID,
  type ExecutionHostId
} from '../../../../shared/execution-host/execution-host'

function signedOut(status: LoftProfileAuthStatus | null): boolean {
  return status?.state === 'local' || status?.state === 'reconnect-required'
}

/** `useLoftCloudSignedOut` for code outside React. */
export function readLoftCloudSignedOut(hostId: ExecutionHostId = LOCAL_EXECUTION_HOST_ID): boolean {
  return (
    hostId === LOCAL_EXECUTION_HOST_ID && signedOut(useAppStore.getState().loftProfileAuthStatus)
  )
}

/**
 * Whether Agent Loft Cloud features of `hostId`'s bots wait on this window's sign-in. Only this computer's:
 * Sign in here signs in this desktop, never a paired server.
 */
export function useLoftCloudSignedOut(hostId: ExecutionHostId = LOCAL_EXECUTION_HOST_ID): boolean {
  return useAppStoreKey(
    'loftProfileAuthStatus',
    (orcaProfileAuthStatus) =>
      hostId === LOCAL_EXECUTION_HOST_ID && signedOut(orcaProfileAuthStatus)
  )
}

/**
 * Whether this computer's bots wait on its Agent Loft sign-in: signed out, or signed in with a sign-in Agent Loft
 * Cloud refuses (its bots.list connector status), which only signing in again fixes.
 */
export function useLoftCloudNeedsSignIn(): boolean {
  const signedOut = useLoftCloudSignedOut(LOCAL_EXECUTION_HOST_ID)
  const connector = useBotHostConnectorStatus(LOCAL_EXECUTION_HOST_ID)
  return signedOut || loftCloudNeedsSignIn(connector)
}
