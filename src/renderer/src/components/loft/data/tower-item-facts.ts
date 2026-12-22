import { isOpenBotItemStatus, type BotItem } from '../../../../../shared/bots/bot-items'
import { botItemQuestionLine } from '../../../../../shared/bots/bot-item-ask'

/** What a bot's own open items say about it (bots.items.owner.list). */
export type TowerItemFacts = {
  /** An item is in Needs you. */
  needsYou: boolean
  /** The newest Needs you item's question line, as its item row shows it, else its title. */
  question: string | null
  needsYouTitle: string | null
  /** An item is Waiting. */
  waiting: boolean
  /** The newest Waiting item's note. */
  waitingOn: string | null
  waitingTitle: string | null
}

// Same line as BotItemRow's question card.
function questionLine({ question }: BotItem): string {
  return question ? (question.gist ?? botItemQuestionLine(question.text)).trim() : ''
}

const newest = (a: BotItem, b: BotItem): number => b.lastActivityAt - a.lastActivityAt

/** Null while the bot's items are unread; a snoozed item is hidden, as its list hides it, until its time. */
export function towerItemFacts(
  items: readonly BotItem[] | null | undefined,
  now: number
): TowerItemFacts | null {
  if (!items) {
    return null
  }
  const open = items
    .filter(
      (item) => isOpenBotItemStatus(item.status) && !(item.snoozedUntil && item.snoozedUntil > now)
    )
    .sort(newest)
  const needs = open.find((item) => item.status === 'needs_you')
  const waiting = open.find((item) => item.status === 'waiting')
  return {
    needsYou: needs !== undefined,
    question: needs ? questionLine(needs) || needs.title : null,
    needsYouTitle: needs?.title.trim() || null,
    waiting: waiting !== undefined,
    waitingOn: waiting?.wait?.text.trim() || null,
    waitingTitle: waiting?.title.trim() || null
  }
}
