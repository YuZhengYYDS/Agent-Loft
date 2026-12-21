import { describe, expect, it } from 'vitest'
import {
  NATIVE_CHAT_PASTED_TEXT_TOKEN,
  nativeChatPastedTextId,
  nativeChatPastedTextToken,
  nativeChatTextHasPastedText
} from './native-chat-pasted-text-reference'

const ID = '0f8fad5b-d9cb-469f-a165-70867728950e'

describe('pasted text draft tokens', () => {
  it('writes agent-loft-paste: and still reads drafts saved with orca-paste:', () => {
    expect(nativeChatPastedTextToken(ID)).toBe(`[Pasted text](agent-loft-paste:${ID})`)
    const old = `[Pasted text](orca-paste:${ID})`
    expect(nativeChatPastedTextId(old)).toBe(ID)
    expect(nativeChatPastedTextId(nativeChatPastedTextToken(ID))).toBe(ID)
    expect(`before ${old} after`.split(NATIVE_CHAT_PASTED_TEXT_TOKEN)).toEqual([
      'before ',
      old,
      ' after'
    ])
    expect(nativeChatTextHasPastedText(`x ${old}`, ID)).toBe(true)
    expect(nativeChatTextHasPastedText(`x ${nativeChatPastedTextToken(ID)}`, ID)).toBe(true)
    expect(nativeChatTextHasPastedText('x', ID)).toBe(false)
  })
})
