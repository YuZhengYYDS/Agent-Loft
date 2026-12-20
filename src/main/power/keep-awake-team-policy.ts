import { ORCA_CLOUD_TEAM_POLICY_FLAGS } from '../../shared/loft-profiles/loft-cloud-team-policy'
import { isTeamFeatureBlocked } from '../loft-profiles/cloud-auth/active-team-capabilities'

export function isKeepAwakeBlockedByTeam(): boolean {
  return isTeamFeatureBlocked(ORCA_CLOUD_TEAM_POLICY_FLAGS.keepAwake)
}
