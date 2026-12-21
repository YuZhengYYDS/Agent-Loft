import { protocol } from 'electron'
import { CONNECTOR_AVATAR_SCHEMES } from '../../shared/connector-avatar-scheme'
import { MEDIA_PREVIEW_SCHEMES } from '../../shared/file-preview/media-preview-scheme'
import { JIRA_IMAGE_SCHEMES } from '../../shared/jira/jira-attachment-image'
import type { JiraAttachmentImageReader } from '../jira/attachments/image-protocol'

/** Default-session preview schemes; DOC_PREVIEW_SCHEME registers lazily on first preview grant/attach. */
export function installPreviewProtocolHandlers(readJiraImage?: JiraAttachmentImageReader): void {
  for (const scheme of MEDIA_PREVIEW_SCHEMES) {
    protocol.handle(scheme, async (request) => {
      const { handleMediaPreviewRequest } = await import('../media/media-preview-protocol')
      return handleMediaPreviewRequest(request)
    })
  }
  for (const scheme of JIRA_IMAGE_SCHEMES) {
    protocol.handle(scheme, async (request) => {
      const { handleJiraImageRequest } = await import('../jira/attachments/image-protocol')
      return handleJiraImageRequest(request, readJiraImage)
    })
  }
  for (const scheme of CONNECTOR_AVATAR_SCHEMES) {
    protocol.handle(scheme, async (request) => {
      const { handleConnectorAvatarRequest } =
        await import('../connector-avatars/connector-avatar-protocol')
      return handleConnectorAvatarRequest(request)
    })
  }
}
