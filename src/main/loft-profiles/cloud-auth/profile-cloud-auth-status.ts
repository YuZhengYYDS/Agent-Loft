import type { LoftProfileAuthStatus } from '../../../shared/loft-profiles/loft-profiles'
import type { ActiveLoftProfileState } from '../profile-index-store'

export function getLoftProfileAuthStatusFromProfile(
  active: ActiveLoftProfileState,
  _userDataPath: string
): LoftProfileAuthStatus {
  return {
    activeProfileId: active.profile.id,
    configured: false,
    state: 'unconfigured',
    persistence: 'none'
  }
}
