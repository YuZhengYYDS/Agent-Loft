import {
  AUTOMATION_EVENT_KINDS,
  type AutomationEventSource
} from '../../shared/automation-event-triggers'
import {
  GOOGLE_EVENT_SOURCES,
  type GoogleEventSource
} from '../../shared/automation-google-triggers'
import type { BotConnectors } from '../../shared/bot-event-sources'
import { quoteCliCommandArgument } from '../arguments/shell-command-quote'
import { GOOGLE_TRIGGER_OPTIONS } from '../google/google-event-trigger-spec'
import { RuntimeClientError } from '../runtime/connection/types'

// A saved host may still report connectors. Only these events are evaluated locally.
export function offeredEventSources(
  only?: AutomationEventSource,
  bot?: BotConnectors
): readonly GoogleEventSource[] {
  if (bot && !bot.google) {
    return []
  }
  return GOOGLE_EVENT_SOURCES.filter((source) => !only || source === only)
}

export function formatAutomationTriggerOptions(
  only?: AutomationEventSource,
  bot?: BotConnectors
): string {
  const sources = offeredEventSources(only, bot)
  const schedule =
    'Use --trigger for a schedule or --once --by <ISO time> with --bot for a one-time reminder.'
  if (only && !offeredEventSources(only).length) {
    return `This event source is unavailable in this build. ${schedule}`
  }
  if (bot && !sources.length) {
    return `Google is off for ${bot.name}. Its owner can enable it with \`agent-loft google bot ${quoteCliCommandArgument(bot.name)} --on\`. ${schedule}`
  }
  return [
    'Use --bot <name> with --on "<source>.<event> [filters]" in `agent-loft automations create`. Repeat --on to match any of several events. Use a separate automation for a schedule.',
    ...sources.map((source) => GOOGLE_TRIGGER_OPTIONS[source]),
    schedule
  ].join('\n\n')
}

function isKnownSource(raw: string): raw is AutomationEventSource {
  return Object.hasOwn(AUTOMATION_EVENT_KINDS, raw)
}

export function parseAutomationEventSource(
  raw: string | undefined
): AutomationEventSource | undefined {
  if (raw !== undefined && !isKnownSource(raw)) {
    throw new RuntimeClientError('invalid_argument', '--source must be gmail or calendar')
  }
  return raw
}
