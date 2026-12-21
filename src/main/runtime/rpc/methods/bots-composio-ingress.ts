// The project's "Composio events" automation: Agent Loft's one address for a Composio project's events.
// It runs nothing itself; the host hands each call to the automation of the bot it's for.
import {
  automationWebhookTrigger,
  EVENT_ONLY_SCHEDULE
} from '../../../../shared/automation-event-triggers'
import type { Automation } from '../../../../shared/automations/automation-definition'
import type { Bot } from '../../../../shared/bot-types'
import { hookIdOfRule } from '../../../../shared/connector-webhook-contract'
import type { ComposioIngress } from '../../../composio/composio-events-ingress'
import type { LoftRuntimeService } from '../../loft-runtime'
import { InvalidArgumentError } from '../core'

export const COMPOSIO_INGRESS_NAME = 'Composio events'

export type ComposioWebhooksSurface = {
  automationOf: (hookId: string) => Automation
  automations: () => readonly Automation[]
  card: (hookId: string) => Promise<{ url: string }>
  reveal: (hookId: string) => Promise<{ url: string }>
  setSecret: (input: {
    hookId: string
    operationId: string
    adapter: 'standard'
    secret: string
  }) => Promise<unknown>
}

export function webhooksOf(_runtime: LoftRuntimeService): ComposioWebhooksSurface {
  throw new InvalidArgumentError('Webhooks aren’t available on this computer.')
}

/** The agent a webhook belongs to; null for a hook this host doesn't have, or without webhooks. */
export function webhookAgentOf(_runtime: LoftRuntimeService, _hookId: string): string | null {
  return null
}

export async function createComposioIngress(
  runtime: LoftRuntimeService,
  bot: Bot
): Promise<ComposioIngress> {
  const automation = await runtime.createAutomation({
    name: COMPOSIO_INGRESS_NAME,
    prompt:
      'Agent Loft hands each Composio event to the automation of the bot it is for. This one only receives them; there is nothing to do.',
    agentId: bot.agent,
    bot: { botId: bot.id, runsIn: 'new', resultsTo: 'none' },
    ...EVENT_ONLY_SCHEDULE,
    on: [{ id: '', source: 'webhook', event: 'call', rev: 0 }]
  })
  const rule = automationWebhookTrigger(automation)
  const hookId = rule ? hookIdOfRule(rule.id) : null
  if (!hookId) {
    throw new Error('Agent Loft couldn’t make the Composio events hook. Try again.')
  }
  return { automationId: automation.id, hookId }
}
