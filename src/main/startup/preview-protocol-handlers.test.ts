import {
  LEGACY_CONNECTOR_AVATAR_SCHEME,
  LEGACY_JIRA_IMAGE_SCHEME,
  LEGACY_MEDIA_PREVIEW_SCHEME
} from '../../shared/legacy/orca-persisted-names'
import { describe, expect, it, vi } from 'vitest'

const handled: string[] = []
vi.mock('electron', () => ({
  protocol: { handle: (scheme: string) => handled.push(scheme) }
}))

describe('installPreviewProtocolHandlers', () => {
  it('handles the new and the pre-1.8.0 scheme of each preview protocol', async () => {
    const { installPreviewProtocolHandlers } = await import('./preview-protocol-handlers')
    installPreviewProtocolHandlers()
    expect(handled.sort()).toEqual(
      [
        'agent-loft-connector-avatar',
        'agent-loft-jira-image',
        'agent-loft-media',
        LEGACY_CONNECTOR_AVATAR_SCHEME,
        LEGACY_JIRA_IMAGE_SCHEME,
        LEGACY_MEDIA_PREVIEW_SCHEME
      ].sort()
    )
  })
})
