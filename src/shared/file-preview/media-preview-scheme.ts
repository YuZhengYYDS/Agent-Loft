import { LEGACY_MEDIA_PREVIEW_SCHEME } from '../legacy/orca-persisted-names'

export const MEDIA_PREVIEW_SCHEME = 'agent-loft-media'
/** The scheme minted by 1.8.0 plus the pre-1.8.0 alias that saved chats and pages may still hold. */
export const MEDIA_PREVIEW_SCHEMES = [MEDIA_PREVIEW_SCHEME, LEGACY_MEDIA_PREVIEW_SCHEME] as const

export function isMediaPreviewProtocol(protocol: string): boolean {
  return MEDIA_PREVIEW_SCHEMES.some((scheme) => protocol === `${scheme}:`)
}
