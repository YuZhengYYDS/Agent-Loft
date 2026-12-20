import { useEffect } from 'react'
import { appStoreActions } from '@/store/actions'
import { useAppStoreKey } from '@/store/use-app-store-keys'

export function useManagedAuthStatus() {
  const authStatus = useAppStoreKey('orcaProfileAuthStatus')
  const authStatusError = useAppStoreKey('orcaProfileAuthStatusError')
  const retrying = useAppStoreKey('orcaProfileAuthStatusLoading')

  useEffect(() => {
    if (authStatus === null && !authStatusError) {
      void appStoreActions.fetchLoftProfileAuthStatus('initial')
    }
  }, [authStatus, authStatusError])

  return {
    authStatus,
    authStatusError,
    retrying,
    retry: () => {
      void appStoreActions.fetchLoftProfileAuthStatus('retry')
    }
  }
}
