import { describe, expect, it } from 'vitest'
import { AgentCardSchema } from './agent-card-contract'
import { agentCardAvatar, agentCardOf } from './shared-agent-card'

const agent = {
  avatar: 'mascot:H1',
  avatarColor: '#f4c4cf',
  avatarOutfit: 'tie',
  slack: null,
  linear: null,
  github: null
}

describe('an agent card', () => {
  it("draws the owner's mascot as the owner dressed it, after the trip through the contract", () => {
    const card = AgentCardSchema.parse(JSON.parse(JSON.stringify(agentCardOf(agent))))
    expect(agentCardAvatar(card)).toEqual({
      avatar: 'mascot:H1',
      avatarColor: '#f4c4cf',
      avatarOutfit: 'tie'
    })
  })

  it('carries no picture but a mascot, and keeps an unknown one for its stand-in', () => {
    expect(agentCardOf({ ...agent, avatar: 'upload:7' })).toBeUndefined()
    expect(agentCardOf({ ...agent, avatar: '🐙' })).toBeUndefined()
    expect(agentCardAvatar({ mascot: 'Z9', color: '#f4c4cf', outfit: 'tie' })).toEqual({
      avatar: 'mascot:Z9',
      avatarColor: '#f4c4cf',
      avatarOutfit: 'tie'
    })
    expect(agentCardAvatar({ mascot: 'H1', color: 'red' })).toEqual({ avatar: 'mascot:H1' })
  })
})
