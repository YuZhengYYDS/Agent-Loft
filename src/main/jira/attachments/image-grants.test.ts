import { describe, expect, it } from 'vitest'
import { LEGACY_JIRA_IMAGE_SCHEME } from '../../../shared/legacy/orca-persisted-names'
import { registerAttachmentImageGrant } from './image-grants'
import type { JiraClientForSite } from '../authenticated-request'

describe('Jira image grants are minted for clients of any version', () => {
  it('uses the scheme a 1.7.x desktop sanitizes and loads', () => {
    const client = { site: { id: 'site-1' } } as unknown as JiraClientForSite
    const meta = { id: '1', filename: 'a.png', mimeType: 'image/png', size: 1 }
    const url = registerAttachmentImageGrant(client, meta as never)
    expect(url.startsWith(`${LEGACY_JIRA_IMAGE_SCHEME}://attachment/`)).toBe(true)
  })
})
