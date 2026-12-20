// Bot rules promise a later turn after background work only to agents checked to start one.
import { describe, expect, it } from 'vitest'
import { botRulesSections } from './bot-preamble'
import { teamSharingForcedForRigs, teamSharingOn } from './team-share/team-sharing-switch'
import { withTeamSharingOn } from './team-share/team-sharing-switch.test-fixture'

const LATER_TURN =
  'If background work you started finishes after this turn, Agent Loft starts a later turn to report it.'

describe('bot rules on a later turn after background work', () => {
  it('state it for a known agent and say nothing about it for Codex or an unproven agent', () => {
    expect(botRulesSections('claude').rules).toContain(LATER_TURN)
    for (const agent of ['codex', 'cursor'] as const) {
      const { rules } = botRulesSections(agent)
      expect(rules).not.toContain('background work you started')
      expect(rules).not.toContain('started on its own')
    }
  })

  it('keeps teammate wording out of bot rules when team sharing is off', () => {
    const off = botRulesSections('claude').rules
    expect(off).not.toContain('one for each teammate it is shared with')
    expect(off).not.toContain('the Home Chat of the person who asked')
    expect(off).not.toContain('the person this chat is for')
    expect(off).toContain('Only when your owner asks you to start fresh')
    expect(off).toContain('When your owner says to forget this conversation')
  })

  describe('with the upstream team sharing test switch set', () => {
    withTeamSharingOn()

    it('keeps cloud sharing disabled while retaining local reminders and chat controls', () => {
      expect(teamSharingForcedForRigs()).toBe(false)
      expect(teamSharingOn()).toBe(false)
      const { rules } = botRulesSections('claude')
      expect(rules).not.toContain('one for each teammate it is shared with')
      expect(rules).not.toContain('the person this chat is for')
      expect(rules).toContain('Only when your owner asks you to start fresh')
      expect(rules).toContain('bot new-chat')
      expect(rules).toContain('--once --by')
    })
  })
})
