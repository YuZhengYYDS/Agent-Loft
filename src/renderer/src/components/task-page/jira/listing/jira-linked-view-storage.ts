import { LEGACY_STORAGE_JIRA_HAS_WORKSPACE_V1 } from '../../../../../../shared/legacy/orca-persisted-names'
const STORAGE_KEY = LEGACY_STORAGE_JIRA_HAS_WORKSPACE_V1

export function loadJiraLinkedView(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'true'
  } catch {
    return false
  }
}

export function saveJiraLinkedView(enabled: boolean): void {
  try {
    if (enabled) {
      localStorage.setItem(STORAGE_KEY, 'true')
    } else {
      localStorage.removeItem(STORAGE_KEY)
    }
  } catch {
    // The view remains usable when device storage is unavailable.
  }
}
