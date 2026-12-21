import { LEGACY_JIRA_IMAGE_SCHEME } from '../legacy/orca-persisted-names'

export const JIRA_IMAGE_SCHEME = 'agent-loft-jira-image'
/** The scheme minted by 1.8.0 plus the pre-1.8.0 alias that saved chats may still hold. */
export const JIRA_IMAGE_SCHEMES = [JIRA_IMAGE_SCHEME, LEGACY_JIRA_IMAGE_SCHEME] as const
export const JIRA_IMAGE_CAPABILITY = 'jira.attachment-images.v1' as const
export const JIRA_IMAGE_MAX_BYTES = 8 * 1024 * 1024
export const JIRA_IMAGE_MAX_REFERENCES = 24
export const JIRA_IMAGE_MAX_PENDING_READS = 96
export const JIRA_IMAGE_CHUNK_BYTES = 64 * 1024
export type JiraMediaFormat = 'reference'

export function jiraImageReference(url: string | undefined): string | null {
  if (!url) {
    return null
  }
  const match =
    /^([a-z-]+):\/\/attachment\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.exec(
      url
    )
  return match && JIRA_IMAGE_SCHEMES.some((scheme) => scheme === match[1]?.toLowerCase())
    ? (match[2] ?? null)
    : null
}

export function isJiraImageMimeType(value: string): boolean {
  return /^image\/(?:png|apng|jpeg|jpg|gif|webp|bmp|avif|tiff|x-icon|vnd\.microsoft\.icon)$/.test(
    value
  )
}
