import { BROWSER_EXTENSION_API_SCHEMES } from '../../../../shared/browser/extensions/browser-extension-worker-api'

/** Registered at preflight with the other privileged schemes; Electron freezes the table at ready. */
export const BROWSER_EXTENSION_API_CUSTOM_SCHEMES: Electron.CustomScheme[] =
  BROWSER_EXTENSION_API_SCHEMES.map((scheme) => ({
    scheme,
    // Why allowServiceWorkers: without it Electron 43 never routes a worker's fetch to the handler.
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
      allowServiceWorkers: true
    }
  }))
