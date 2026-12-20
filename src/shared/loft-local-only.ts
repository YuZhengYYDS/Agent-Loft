import { currentWireName } from './remote-runtime/protocol/loft-wire-names'

// This distribution has no upstream cloud clients, even on managed hosts or with saved sessions.
export const LOFT_LOCAL_ONLY: boolean = true

export function requireCloudService(): void {
  throw new Error('Cloud services are unavailable in Agent Loft.')
}

export function isCloudRpc(sent: string): boolean {
  const method = currentWireName(sent)
  // External conversations also use these two routes for direct, host-local replies.
  if (method === 'connector.reply' || method === 'connector.wakeReplyPlace') {
    return false
  }
  return (
    /^(?:artifacts|connector|webhooks|bots\.(?:connect|connector|connectors|share|teamShares|slack|github|linear|discord)|bots\.avatar\.slackIcon)(?:\.|$)/.test(
      method
    ) ||
    /^(?:loftAccount\.(?:signIn\..+|selectOrg|signOut)|skills\.share|pairing\.provisionRelay|notifications\.(?:registerPush|testPush|unregisterPush)|plugins\.(?:update|catalog.+))$/.test(
      method
    )
  )
}
