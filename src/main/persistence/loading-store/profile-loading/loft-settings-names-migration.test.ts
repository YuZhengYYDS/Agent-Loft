import { describe, expect, it } from 'vitest'
import {
  LEGACY_ANTIGRAVITY_GOOGLE_SIGN_IN,
  LEGACY_CHAT_HISTORY_PERF_NOTICE,
  LEGACY_EPHEMERAL_VM_CHECKOUT_MODE,
  LEGACY_FEATURE_TIP_CLI,
  LEGACY_LINEAR_MODE,
  LEGACY_PARTITION_NAME_PREFIX,
  LEGACY_SETTINGS_KEYS,
  LEGACY_SHORTCUT_POLICY_FIRST
} from '../../../../shared/legacy/orca-persisted-names'
import { applyLoftSettingsNames } from './loft-settings-names-migration'

const [TRUSTED_HOOKS, DELETE_CHATS, HISTORY_NOTICE, CREATED_AT, CREATION_SOURCE, CREATION_LAYOUT] =
  LEGACY_SETTINGS_KEYS

function legacyProfile() {
  return {
    settings: {
      [DELETE_CHATS]: true,
      [HISTORY_NOTICE]: false,
      // Both names: a 1.8.0 write already happened, so its value wins.
      loftChatHistoryNoticeEligible: true,
      terminalShortcutPolicy: LEGACY_SHORTCUT_POLICY_FIRST,
      perfNoticesOff: ['disk-almost-full', LEGACY_CHAT_HISTORY_PERF_NOTICE, 'newer-notice'],
      antigravityGoogleSignIn: LEGACY_ANTIGRAVITY_GOOGLE_SIGN_IN
    },
    ui: {
      [TRUSTED_HOOKS]: { '/repo': ['hook-a'] },
      featureTipsSeenIds: [LEGACY_FEATURE_TIP_CLI, 'loft-cli', 'other-tip'],
      taskResumeState: { linearMode: LEGACY_LINEAR_MODE, linearQuery: 'q' }
    },
    worktreeMeta: {
      w1: { [CREATED_AT]: 5, [CREATION_SOURCE]: 'cli', [CREATION_LAYOUT]: 'grid', comment: 'x' },
      w2: { comment: 'untouched' },
      w3: { ephemeralVmCheckoutMode: LEGACY_EPHEMERAL_VM_CHECKOUT_MODE },
      w4: { ephemeralVmCheckoutMode: 'provisioned-root' }
    },
    workspaceSession: {
      browser: [
        {
          id: 'b1',
          sessionPartition: `${LEGACY_PARTITION_NAME_PREFIX}profile-p1-browser-default`,
          title: `${LEGACY_PARTITION_NAME_PREFIX}x y`
        }
      ]
    }
  }
}

describe('profile settings saved by 1.7.x', () => {
  it('moves keys and values to their 1.8.0 names once', () => {
    const state = legacyProfile()
    let saves = 0
    applyLoftSettingsNames(state, () => void saves++)
    expect(saves).toBe(1)
    expect(state).toEqual({
      settings: {
        deleteLoftChatsWithWorkspace: true,
        loftChatHistoryNoticeEligible: true,
        terminalShortcutPolicy: 'loft-first',
        perfNoticesOff: ['disk-almost-full', 'loft-chat-history', 'newer-notice'],
        antigravityGoogleSignIn: 'auto'
      },
      ui: {
        trustedLoftHooks: { '/repo': ['hook-a'] },
        featureTipsSeenIds: ['loft-cli', 'other-tip'],
        taskResumeState: { linearMode: 'in-loft', linearQuery: 'q' }
      },
      worktreeMeta: {
        w1: {
          loftCreatedAt: 5,
          loftCreationSource: 'cli',
          loftCreationWorkspaceLayout: 'grid',
          comment: 'x'
        },
        w2: { comment: 'untouched' },
        w3: { ephemeralVmCheckoutMode: 'loft-worktree' },
        w4: { ephemeralVmCheckoutMode: 'provisioned-root' }
      },
      workspaceSession: {
        browser: [
          {
            id: 'b1',
            sessionPartition: 'persist:loft-profile-p1-browser-default',
            title: `${LEGACY_PARTITION_NAME_PREFIX}x y`
          }
        ]
      }
    })
    const migrated = structuredClone(state)
    applyLoftSettingsNames(state, () => void saves++)
    expect(saves).toBe(1)
    expect(state).toEqual(migrated)
  })
})

it('moves a re-hashed plugin approval only while it still names the 1.7.x fingerprint', () => {
  const state = { settings: { pluginConsents: { 'a.moved': 'old', 'b.reapproved': 'newer' } } }
  let saves = 0
  const moves = {
    'a.moved': { from: 'old', to: 'new' },
    'b.reapproved': { from: 'old', to: 'new' }
  }
  applyLoftSettingsNames(state, () => saves++, moves)
  expect(state.settings.pluginConsents).toEqual({ 'a.moved': 'new', 'b.reapproved': 'newer' })
  applyLoftSettingsNames(state, () => saves++, moves)
  expect(saves).toBe(1)
})
