// Image chip tokens retain attachment identity; thumbnail order supplies numbers only at send.

import { LEGACY_IMAGE_REFERENCE_SCHEME } from '../../legacy/orca-persisted-names'

export const IMAGE_REFERENCE_SCHEME = 'loft-image:'
// Drafts and messages saved by <=1.7.x hold the old scheme; both are read.
const IMAGE_REFERENCES = new RegExp(
  `\\[Image\\]\\((?:${IMAGE_REFERENCE_SCHEME}|${LEGACY_IMAGE_REFERENCE_SCHEME})([A-Za-z0-9._:-]{1,200})\\)`,
  'g'
)

export function imageReferenceToken(attachmentId: string): string {
  return `[Image](${IMAGE_REFERENCE_SCHEME}${attachmentId})`
}

/** Each chip goes with the space inserted after it, as the editor deletes it. */
export function withoutImageReference(text: string, attachmentId: string): string {
  let next = text
  for (const scheme of [IMAGE_REFERENCE_SCHEME, LEGACY_IMAGE_REFERENCE_SCHEME]) {
    const token = `[Image](${scheme}${attachmentId})`
    next = next.replaceAll(`${token} `, '').replaceAll(token, '')
  }
  return next
}

/** Spaces keep inserted chips separate from the words on either side of the caret. */
export function imageReferenceInsertion(
  before: string,
  after: string,
  ids: readonly string[]
): string {
  if (ids.length === 0) {
    return ''
  }
  const tokens = ids.map(imageReferenceToken).join(' ')
  return `${before && !/\s$/.test(before) ? ' ' : ''}${tokens}${/^\s/.test(after) ? '' : ' '}`
}

export function splitImageReferences(text: string): (string | { attachmentId: string })[] {
  const parts: (string | { attachmentId: string })[] = []
  let last = 0
  for (const match of text.matchAll(IMAGE_REFERENCES)) {
    if (match.index > last) {
      parts.push(text.slice(last, match.index))
    }
    parts.push({ attachmentId: match[1] ?? '' })
    last = match.index + match[0].length
  }
  if (last < text.length) {
    parts.push(text.slice(last))
  }
  return parts
}

export function replaceImageReferences(
  text: string,
  replace: (attachmentId: string) => string
): string {
  return text.replace(IMAGE_REFERENCES, (_token, attachmentId: string) => replace(attachmentId))
}
