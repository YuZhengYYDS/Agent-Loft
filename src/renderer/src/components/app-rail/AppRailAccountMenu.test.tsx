import { describe, expect, it } from 'vitest'
import type { LoftProfileCloudSummary } from '../../../../shared/loft-profiles/loft-profiles'
import { appRailAccount } from './AppRailAccountMenu'

const CLOUD: LoftProfileCloudSummary = {
  cloudProfileId: 'c1',
  userId: 'u1',
  email: 'alex@example.com',
  displayName: 'Alex Chen',
  linkedAt: 1
}

describe('appRailAccount', () => {
  it('prefers the display name, then the email, then the fallback', () => {
    expect(appRailAccount(CLOUD, 'Agent Loft account')).toEqual({
      name: 'Alex Chen',
      email: 'alex@example.com',
      initial: 'A'
    })
    expect(appRailAccount({ ...CLOUD, displayName: '  ' }, 'Agent Loft account').name).toBe(
      'alex@example.com'
    )
    expect(appRailAccount(undefined, 'Agent Loft account')).toEqual({
      name: 'Agent Loft account',
      email: undefined,
      initial: 'O'
    })
  })
})
