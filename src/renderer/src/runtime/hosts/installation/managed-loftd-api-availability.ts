import type { ManagedLoftdPreloadApi } from '../../../../../preload/api/runtime/managed-loftd-api'
import { isWebClientLocation } from '@/app-shell/platform/web-client-location'

/** Web fallback stubs cannot manage SSH hosts. */
export function getManagedLoftdApi(): ManagedLoftdPreloadApi | undefined {
  return isWebClientLocation() ? undefined : window.api.runtimeEnvironments.managedLoftd
}
