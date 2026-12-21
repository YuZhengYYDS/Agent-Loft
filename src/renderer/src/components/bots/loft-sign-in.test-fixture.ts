// This window's Agent Loft account, signed in or out, for tests and screenshots of what waits on sign-in.
import { useAppStore } from '@/store'
import type { AppState } from '@/store/types'
import type { LoftProfileAuthStatus } from '../../../../shared/loft-profiles/loft-profiles'
import type { NativeChatBotKickoffView } from '../native-chat/native-chat-bot-kickoff-view'

export const LOFT_CONNECTED: LoftProfileAuthStatus = {
  activeProfileId: 'p1',
  configured: true,
  state: 'connected',
  persistence: 'encrypted'
}
export const LOFT_SIGNED_OUT: LoftProfileAuthStatus = { ...LOFT_CONNECTED, state: 'local' }

/** Sign in as the browser would finish it: `before` runs, then the window is signed in. */
export function loftSignIn(before?: () => unknown): AppState['connectCurrentLoftProfile'] {
  return async () => {
    await before?.()
    useAppStore.setState({ loftProfileAuthStatus: LOFT_CONNECTED })
    return { status: 'connected', auth: LOFT_CONNECTED, activeProfileId: 'p1', profiles: [] }
  }
}

/** A bot chat that takes every send. */
export function chatTakingSends(
  send: (text: string) => Promise<boolean>
): NativeChatBotKickoffView {
  return {
    live: false,
    send,
    sendBlockedReason: () => undefined,
    bot: null,
    sessionId: 'chat-1',
    firstScreen: null,
    firstKickoffId: null
  }
}
