import { useCardBot } from '@/lib/bot-catalog'
import type { ConnectorOffer } from '../../../../shared/bots/bot-connector-offer'
import { NativeChatGoogleOfferCard } from './NativeChatGoogleOfferCard'

export function NativeChatConnectorOfferCard({
  offer,
  messageId,
  fallback
}: {
  offer: ConnectorOffer
  messageId: string
  fallback: string
}): React.JSX.Element | null {
  const { bot } = useCardBot(offer.botId)
  if (offer.signIn || offer.source !== 'google') {
    return null
  }
  return bot ? (
    <NativeChatGoogleOfferCard bot={bot} messageId={messageId} />
  ) : (
    <p className="text-sm text-chat-foreground-faint">{fallback}</p>
  )
}
