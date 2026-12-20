import { LOFT_CLOUD_TEAM_POLICY_FLAGS } from '../../shared/loft-profiles/loft-cloud-team-policy'
import { isTeamFeatureBlocked } from '../loft-profiles/cloud-auth/active-team-capabilities'

export function isKeepAwakeBlockedByTeam(): boolean {
  return isTeamFeatureBlocked(LOFT_CLOUD_TEAM_POLICY_FLAGS.keepAwake)
}
