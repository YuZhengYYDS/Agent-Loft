// Whether bots are on: the user's setting, unless their Agent Loft Cloud team blocks them. Kept apart from the bot
// catalog so workspace activation and the app rail can read it without importing the catalog (which imports them).
import type { AppState } from '@/store/types'
import {
  isLoftCloudTeamFeatureBlocked,
  LOFT_CLOUD_TEAM_POLICY_FLAGS
} from '../../../shared/loft-profiles/loft-cloud-team-policy'

export function selectBotsEnabled(
  state: Pick<AppState, 'settings' | 'loftProfileAuthStatus'>
): boolean {
  return (
    state.settings?.botsEnabled !== false &&
    !isLoftCloudTeamFeatureBlocked(state.loftProfileAuthStatus, LOFT_CLOUD_TEAM_POLICY_FLAGS.bots)
  )
}
