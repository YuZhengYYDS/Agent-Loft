import type { SkillCloudOwnedShare } from '../../../../../shared/skills/sharing/skill-cloud-contract'

export type OwnedSkillShares = {
  shares: SkillCloudOwnedShare[]
  loading: boolean
  error: string | null
  busyShareId: string | null
  refresh: () => void
  revoke: (share: SkillCloudOwnedShare) => Promise<void>
}

export function useOwnedSkillShares(): OwnedSkillShares {
  return {
    shares: [],
    loading: false,
    error: null,
    busyShareId: null,
    refresh: () => {},
    revoke: async () => {}
  }
}
