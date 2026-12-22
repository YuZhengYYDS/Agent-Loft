import { isOpenBotItemStatus, type BotItem } from '../../../../../shared/bots/bot-items'

/** What a bot's own open items say about it (bots.items.owner.list). */
export type TowerItemFacts = {
  /** An item is in Needs you. */
  needsYou: boolean
  /** The newest Needs you item's question, else its title. */
  question: string | null
  /** An item is Waiting. */
  waiting: boolean
  /** The newest Waiting item's note. */
  waitingOn: string | null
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
    question: needs ? needs.question?.text.trim() || needs.title : null,
    waiting: waiting !== undefined,
    waitingOn: waiting?.wait?.text.trim() || null
  }
}
