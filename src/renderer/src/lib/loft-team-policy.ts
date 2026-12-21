import { useAppStoreKey } from '@/store/use-app-store-keys'
import {
  isLoftCloudTeamFeatureBlocked,
  type LoftCloudTeamFeatureFlag
} from '../../../shared/loft-profiles/loft-cloud-team-policy'

export function useLoftTeamFeatureBlocked(flag: LoftCloudTeamFeatureFlag): boolean {
  return useAppStoreKey('loftProfileAuthStatus', (orcaProfileAuthStatus) =>
    isLoftCloudTeamFeatureBlocked(orcaProfileAuthStatus, flag)
  )
}
