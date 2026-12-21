import { PLUGIN_IMAGE_SCHEMES } from '../../../shared/plugins/images/plugin-image-url'

/** Declared before app ready (Electron freezes privileged schemes then); kept apart from the
 *  handler so startup does not load the plugin module graph. */
export const PLUGIN_IMAGE_CUSTOM_SCHEMES: Electron.CustomScheme[] = PLUGIN_IMAGE_SCHEMES.map(
  (scheme) => ({
    scheme,
    // Why corsEnabled: plugin font files load in CORS mode, which a scheme must opt into.
    privileges: { standard: true, secure: true, stream: true, corsEnabled: true }
  })
)
