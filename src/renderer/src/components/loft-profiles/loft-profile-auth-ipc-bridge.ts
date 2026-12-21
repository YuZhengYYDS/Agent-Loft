import { toast } from 'sonner'
import { useAppStore } from '../../store'
import { SIGN_IN_FAILED_TOAST_ID } from '../../store/slices/loft-profiles/loft-profiles-auth-actions'
import { subscribeAppStoreKeys } from '../../store/use-app-store-keys'

export function registerLoftProfileAuthIpcBridge(unsubs: (() => void)[]): void {
  const api = window.api.loftProfiles
  let wasConnected = useAppStore.getState().loftProfileAuthStatus?.state === 'connected'
  unsubs.push(
    subscribeAppStoreKeys(['loftProfileAuthStatus'], () => {
      const connected = useAppStore.getState().loftProfileAuthStatus?.state === 'connected'
      // Why: the failed sign-in toast has no timeout, so any route that signs in must clear it.
      if (connected && !wasConnected) {
        toast.dismiss(SIGN_IN_FAILED_TOAST_ID)
      }
      wasConnected = connected
    })
  )
  if (typeof api?.onAuthStatusChanged === 'function') {
    unsubs.push(
      api.onAuthStatusChanged(() => {
        void useAppStore.getState().fetchLoftProfileAuthStatus()
      })
    )
  }
  if (typeof api?.onSignInProgressChanged === 'function') {
    // Why: a sign-in can already be in flight when this window loads; a later event or teardown wins.
    let ignoreSnapshot = false
    const unsubscribe = api.onSignInProgressChanged((progress) => {
      ignoreSnapshot = true
      useAppStore.setState({ loftProfileSignInProgress: progress })
    })
    unsubs.push(() => {
      ignoreSnapshot = true
      unsubscribe()
    })
    void Promise.resolve()
      .then(() => api.signInProgress())
      .then((progress) => {
        if (!ignoreSnapshot) {
          useAppStore.setState({ loftProfileSignInProgress: progress ?? null })
        }
      })
      .catch(() => {})
  }
}
