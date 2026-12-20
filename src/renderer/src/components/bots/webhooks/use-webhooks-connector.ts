// Webhooks in a bot's connector lists. There's no account to link, so the first hook is the connector,
// and it shows only once the bot's host says webhooks are on.
import type { BotRef } from '@/lib/bot-hosts'
import { translate } from '@/i18n/i18n'

/** Null until the host answers, and while the cloud or this Orca has no webhooks: nothing to offer then. */
export function useWebhooksConnector(_bot: BotRef): 'added' | 'available' | null {
  return null
}

/** The bot's Chat with "Set up a webhook that " typed: hooks are made there. */
export function webhookSetUpDraft(): string {
  return translate('bots.webhooks.setUpDraft', 'Set up a webhook that ')
}
