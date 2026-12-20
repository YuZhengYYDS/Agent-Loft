// The line a finished worker's report carries when the worker was started for an open item: the item
// as it is now, and the commands that update it.
import type { BotItem } from './bot-items'
import { botItemStatusName } from './bot-item-status-name'
import { slackThreadRefOfLink } from '../connectors/slack-mirror-state'

export type BotItemReportFact = Pick<BotItem, 'number' | 'title' | 'status' | 'doneMeans'> & {
  /** The thread, issue or pull request the item's work started in, where its result is owed. */
  startedIn?: string
}

const oneLine = (text: string): string => text.replace(/\s+/g, ' ').trim()

/** Cloud Slack connector delivery is disabled in this local Agent Loft build, so never emit `slack post`. */
export function slackThreadPostCommand(_place: string, _cli: string): string | null {
  return null
}

function startedInNote(place: string, itemNumber: number): string {
  if (slackThreadRefOfLink(place) !== null) {
    return `Its work originally started in ${place} (cloud Slack delivery is disabled in this local build; record what this result settles on item ${itemNumber} or in chat).`
  }
  return `Its work started in ${place}: post what this result settles there.`
}

export function formatBotItemReportHint(item: BotItemReportFact, cli = 'agent-loft'): string {
  const doneMeans = item.doneMeans ? oneLine(item.doneMeans) : ''
  const status = botItemStatusName(item.status, (_key, fallback) => fallback)
  return [
    `This worker was started for item ${item.number}, "${oneLine(item.title)}" (${status}).`,
    ...(doneMeans ? [`Done means: ${doneMeans}${/[.!?]$/.test(doneMeans) ? '' : '.'}`] : []),
    `If this result changes the item, update it with ${cli} bot item <cancel|comment|done|set> ${item.number}.`,
    ...(item.startedIn ? [startedInNote(item.startedIn, item.number)] : [])
  ].join(' ')
}
