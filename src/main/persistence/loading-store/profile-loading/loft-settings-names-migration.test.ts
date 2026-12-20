import { describe, expect, it } from 'vitest'
import {
  LEGACY_FEATURE_TIP_CLI,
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
      terminalShortcutPolicy: LEGACY_SHORTCUT_POLICY_FIRST
    },
    ui: {
      [TRUSTED_HOOKS]: { '/repo': ['hook-a'] },
      featureTipsSeenIds: [LEGACY_FEATURE_TIP_CLI, 'loft-cli', 'other-tip']
    },
    worktreeMeta: {
      w1: { [CREATED_AT]: 5, [CREATION_SOURCE]: 'cli', [CREATION_LAYOUT]: 'grid', comment: 'x' },
      w2: { comment: 'untouched' }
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
        terminalShortcutPolicy: 'loft-first'
      },
      ui: {
        trustedLoftHooks: { '/repo': ['hook-a'] },
        featureTipsSeenIds: ['loft-cli', 'other-tip']
      },
      worktreeMeta: {
        w1: {
          loftCreatedAt: 5,
          loftCreationSource: 'cli',
          loftCreationWorkspaceLayout: 'grid',
          comment: 'x'
        },
        w2: { comment: 'untouched' }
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
