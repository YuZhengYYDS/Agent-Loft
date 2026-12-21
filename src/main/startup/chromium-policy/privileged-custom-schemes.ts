import { BROWSER_EXTENSION_API_CUSTOM_SCHEMES } from '../../browser/extensions/api-runtime/browser-extension-api-scheme'
import { CONNECTOR_AVATAR_SCHEMES } from '../../../shared/connector-avatar-scheme'
import { JIRA_IMAGE_SCHEMES } from '../../../shared/jira/jira-attachment-image'
import { MEDIA_PREVIEW_SCHEMES } from '../../../shared/file-preview/media-preview-scheme'
import { PLUGIN_IMAGE_CUSTOM_SCHEMES } from '../../plugins/media/plugin-image-scheme'
import { PLUGIN_FRAME_CUSTOM_SCHEME } from '../../plugins/panels/guest-isolation/plugin-frame-scheme'

const MEDIA_PREVIEW_CUSTOM_SCHEMES: Electron.CustomScheme[] = MEDIA_PREVIEW_SCHEMES.map(
  (scheme) => ({
    scheme,
    // No fetch or CORS: only <img>/<video>/<audio> elements load these URLs; PDF ranges go over IPC.
    privileges: { standard: true, secure: true, stream: true }
  })
)

const JIRA_IMAGE_CUSTOM_SCHEMES: Electron.CustomScheme[] = JIRA_IMAGE_SCHEMES.map((scheme) => ({
  scheme,
  privileges: { standard: true, secure: true, stream: true }
}))

const CONNECTOR_AVATAR_CUSTOM_SCHEMES: Electron.CustomScheme[] = CONNECTOR_AVATAR_SCHEMES.map(
  (scheme) => ({ scheme, privileges: { standard: true, secure: true } })
)

/** Registered with doc preview's in one call: each registerSchemesAsPrivileged call replaces the last. */
export const PRIVILEGED_CUSTOM_SCHEMES: Electron.CustomScheme[] = [
  ...MEDIA_PREVIEW_CUSTOM_SCHEMES,
  ...JIRA_IMAGE_CUSTOM_SCHEMES,
  ...BROWSER_EXTENSION_API_CUSTOM_SCHEMES,
  ...PLUGIN_IMAGE_CUSTOM_SCHEMES,
  PLUGIN_FRAME_CUSTOM_SCHEME,
  ...CONNECTOR_AVATAR_CUSTOM_SCHEMES
]
