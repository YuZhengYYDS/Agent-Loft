import { useEffect } from 'react'
import { appStoreActions } from '@/store/actions'

/** Refresh cached auth on surface mount so post-launch revocation appears; retain the cached display while fetching. */
export function useLoftProfileAuthStatusRefresh(): void {
  const fetchAuthStatus = appStoreActions.fetchLoftProfileAuthStatus
  useEffect(() => {
    void fetchAuthStatus()
  }, [fetchAuthStatus])
}
