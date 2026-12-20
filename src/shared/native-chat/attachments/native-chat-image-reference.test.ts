import { describe, expect, it } from 'vitest'
import { LEGACY_IMAGE_REFERENCE_SCHEME } from '../../legacy/orca-persisted-names'
import {
  imageReferenceToken,
  replaceImageReferences,
  splitImageReferences,
  withoutImageReference
} from './native-chat-image-reference'

const legacyToken = (id: string): string => `[Image](${LEGACY_IMAGE_REFERENCE_SCHEME}${id})`

describe('image references', () => {
  it('writes the 1.8.0 scheme and reads tokens 1.7.x saved', () => {
    expect(imageReferenceToken('a1')).toBe('[Image](loft-image:a1)')
    const text = `see ${legacyToken('old')} and ${imageReferenceToken('new')}.`
    expect(splitImageReferences(text)).toEqual([
      'see ',
      { attachmentId: 'old' },
      ' and ',
      { attachmentId: 'new' },
      '.'
    ])
    expect(replaceImageReferences(text, (id) => `#${id}`)).toBe('see #old and #new.')
    expect(withoutImageReference(`${legacyToken('x')} keep`, 'x')).toBe('keep')
  })
})
