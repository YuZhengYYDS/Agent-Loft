import { describe, expect, it } from 'vitest'
import type { BotItem } from '../../../../../shared/bots/bot-items'
import { towerItemFacts } from './tower-item-facts'

function item(over: Partial<BotItem>): BotItem {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the facts read only these fields.
  return {
    title: 'Accept case 12',
    status: 'needs_you',
    question: null,
    wait: null,
    snoozedUntil: null,
    lastActivityAt: 1,
    ...over
  } as BotItem
}

const asked = (question: { text: string; gist?: string } | null) =>
  towerItemFacts([item({ question: question && { eventId: 'e1', ...question } })], 10)?.question

describe('tower item facts', () => {
  it('shows only the question line, as the item row does, else the title', () => {
    expect(
      asked({ text: '验收用例 12 有两种读法，按哪一种验收？\n- 按文档原文\n- 按参考图' })
    ).toBe('验收用例 12 有两种读法，按哪一种验收？')
    expect(asked({ text: '## Pick **one** of `a` or [b](https://x.test)\n\nmore' })).toBe(
      'Pick one of a or b'
    )
    expect(asked({ text: 'Long body\n- a', gist: 'Which one?' })).toBe('Which one?')
    expect(asked(null)).toBe('Accept case 12')
  })

  it('names the needs-you and waiting items by title', () => {
    const facts = towerItemFacts(
      [
        item({ title: 'Old ask', lastActivityAt: 1 }),
        item({ title: 'New ask', lastActivityAt: 3 }),
        item({ title: 'Wait CI', status: 'waiting', wait: { text: 'CI', at: 2 } })
      ],
      10
    )
    expect(facts).toMatchObject({
      needsYouTitle: 'New ask',
      waitingTitle: 'Wait CI',
      waitingOn: 'CI'
    })
  })
})
