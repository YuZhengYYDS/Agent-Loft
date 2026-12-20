import type { OrcaProfileAuthStatus } from '../../../shared/loft-profiles/loft-profiles'
import type { ActiveOrcaProfileState } from '../profile-index-store'

export function getOrcaProfileAuthStatusFromProfile(
  active: ActiveOrcaProfileState,
  _userDataPath: string
): OrcaProfileAuthStatus {
  return {
    activeProfileId: active.profile.id,
    configured: false,
    state: 'unconfigured',
    persistence: 'none'
  }
}
