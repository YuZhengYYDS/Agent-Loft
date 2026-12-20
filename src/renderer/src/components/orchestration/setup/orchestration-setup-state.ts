import {
  STORAGE_ORCHESTRATION_ENABLED,
  STORAGE_ORCHESTRATION_SETUP_DISMISSED
} from '../../../../../shared/browser-storage/browser-storage-keys'
export const ORCHESTRATION_SETUP_STATE_EVENT = 'orca:orchestration-setup-state'
export const ORCHESTRATION_ENABLED_STORAGE_KEY = STORAGE_ORCHESTRATION_ENABLED
export const ORCHESTRATION_SETUP_DISMISSED_STORAGE_KEY = STORAGE_ORCHESTRATION_SETUP_DISMISSED

export function isOrchestrationSetupEnabled(): boolean {
  return localStorage.getItem(ORCHESTRATION_ENABLED_STORAGE_KEY) === '1'
}

export function markOrchestrationSetupComplete(): void {
  localStorage.setItem(ORCHESTRATION_ENABLED_STORAGE_KEY, '1')
  notifyOrchestrationSetupStateChanged()
}

export function isOrchestrationSetupDismissed(): boolean {
  return localStorage.getItem(ORCHESTRATION_SETUP_DISMISSED_STORAGE_KEY) === '1'
}

export function notifyOrchestrationSetupStateChanged(): void {
  window.dispatchEvent(new CustomEvent(ORCHESTRATION_SETUP_STATE_EVENT))
}
