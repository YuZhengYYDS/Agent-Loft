import { isAppSilencedByMacosFocus } from './macos-focus-state'
import { getMacosNotificationBundleId } from './macos-notification-bundle-id'
import { isWindowsFocusAssistActive } from './windows-focus-state'

/** True when a system Focus may silence Agent Loft's notifications, so Agent Loft must not play their sound. */
export async function isLoftSilencedByFocus(): Promise<boolean> {
  if (process.platform === 'darwin') {
    return isAppSilencedByMacosFocus(getMacosNotificationBundleId())
  }
  if (process.platform === 'win32') {
    return isWindowsFocusAssistActive()
  }
  return false
}
