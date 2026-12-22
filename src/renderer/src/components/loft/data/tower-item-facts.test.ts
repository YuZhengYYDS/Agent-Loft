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

const asked = (
  question: { text: string; gist?: string; decisions?: { question: string; replies: [] }[] } | null
) => towerItemFacts([item({ question: question && { eventId: 'e1', ...question } })], 10)?.question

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

  it('reads the stored shape of an ask with options and no context, whose gist is empty', () => {
    // As BotItemsStore stores `ask.questions` with two options and no context (astra6.3, db126.json).
    const stored = {
      eventId: 'e2',
      text: '验收用例 12 有两种读法，按哪一种验收？\n   - 按文档原文\n   - 按参考图',
      gist: '',
      decisions: [
        {
          question: '验收用例 12 有两种读法，按哪一种验收？',
          replies: [
            { label: '按文档原文', recommended: false },
            { label: '按参考图', recommended: false }
          ]
        }
      ]
    }
    const line = (question: typeof stored) =>
      towerItemFacts([item({ title: '核对验收文档', question })], 10)?.question
    expect(line(stored)).toBe('验收用例 12 有两种读法，按哪一种验收？')
    expect(line({ ...stored, gist: '  ' })).toBe('验收用例 12 有两种读法，按哪一种验收？')
    expect(line({ ...stored, gist: ' Which reading? ' })).toBe(
      '验收用例 12 有两种读法，按哪一种验收？'
    )
    expect(line({ ...stored, text: '' })).toBe('验收用例 12 有两种读法，按哪一种验收？')
    expect(line({ ...stored, text: '', decisions: [] })).toBe('核对验收文档')
  })

  it('shows the first question line before the note, then the note, then the text, then the title', () => {
    const ask = (question: string): { question: string; replies: [] } => ({ question, replies: [] })
    const note = 'We read case 12 two ways.\nThe document and the picture disagree.'
    expect(
      asked({
        text: note,
        gist: 'We read case 12 two ways.',
        decisions: [ask('Which reading do we accept?')]
      })
    ).toBe('Which reading do we accept?')
    expect(
      asked({
        text: note,
        gist: 'We read case 12 two ways.',
        decisions: [ask('Which reading?'), ask('Who signs off?'), ask('By when?')]
      })
    ).toBe('Which reading?')
    expect(asked({ text: 'Ship it?\nmore', gist: 'Ship the build?' })).toBe('Ship the build?')
    expect(asked({ text: 'Ship it?\nmore' })).toBe('Ship it?')
    expect(asked({ text: '', decisions: [ask('Use **`main`** or `next`?')] })).toBe(
      'Use main or next?'
    )
    expect(asked({ text: '', gist: '', decisions: [ask(' ')] })).toBe('Accept case 12')
  })

  it('makes the title fallback one plain line, and keeps the raw title as the current task', () => {
    const title = '## 走 **文档** 还是 `main`？\n第二行文字'
    const facts = towerItemFacts([item({ title })], 10)
    expect(facts?.question).toBe('走 文档 还是 main？')
    expect(facts?.needsYouTitle).toBe(title)
    expect(towerItemFacts([item({ title: '核对验收文档' })], 10)?.question).toBe('核对验收文档')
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
