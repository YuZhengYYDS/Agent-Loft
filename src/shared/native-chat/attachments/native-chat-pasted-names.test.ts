import { describe, expect, it } from 'vitest'
import {
  agentSessionPastedImageName,
  agentSessionPastedTextName
} from '../../agent-session/agent-session-attachments'
import { LEGACY_PASTE_FILE_PREFIX } from '../../legacy/orca-persisted-names'
import { isNativeChatPastedImagePath, isNativeChatPastedTextPath } from './native-chat-image-label'
import { chatTextAttachmentName } from './native-chat-text-attachment-references'

const UUID = '3f2a9c1e-1b2c-4d3e-8f4a-5b6c7d8e9f01'

describe('pasted file names', () => {
  it('writes loft-paste- and still recognizes what 1.7.x stored', () => {
    expect(agentSessionPastedImageName(1700000000000, UUID)).toBe(
      `loft-paste-1700000000000-${UUID}.png`
    )
    expect(agentSessionPastedTextName(5, UUID)).toBe(`loft-paste-5-${UUID}.txt`)
    for (const prefix of ['loft-paste-', LEGACY_PASTE_FILE_PREFIX]) {
      expect(isNativeChatPastedImagePath(`/a/${prefix}1700000000000-${UUID}.png`)).toBe(true)
      expect(isNativeChatPastedTextPath(`/a/${prefix}5-${UUID}.txt`)).toBe(true)
      expect(chatTextAttachmentName(`/a/${prefix}5-${UUID}.txt`, 'Pasted text')).toBe('Pasted text')
    }
    expect(isNativeChatPastedImagePath(`/a/other-1700000000000-${UUID}.png`)).toBe(false)
  })
})
