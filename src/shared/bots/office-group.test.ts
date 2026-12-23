import { describe, expect, it } from 'vitest'
import { BotGroupSchema, type BotGroup } from './bot-group-record-schema'
import {
  filterNonOfficeBotGroups,
  findOfficeManagedGroup,
  isOfficeManagedGroup,
  orderOfficeMembers
} from './office-group'

function makeGroup(overrides: Partial<BotGroup>): BotGroup {
  return {
    id: 'group-1',
    name: 'Engineering',
    hostId: 'local',
    revision: 1,
    folder: 'group-1',
    folderWorkspaceId: 'fw-group-1',
    createdAt: 1,
    members: [{ botId: 'bot-a', sessionId: 'bot-group-member-a' }],
    replyMode: { kind: 'bot', botId: 'bot-a' },
    ...overrides
  }
}

describe('office-group helpers and schema contract', () => {
  it('identifies the Office group strictly by managedBy === "office", never by name', () => {
    const managed = makeGroup({ id: 'g-office', name: 'Office', managedBy: 'office' })
    const userNamedOffice = makeGroup({ id: 'g-user-office', name: 'Office' })
    const devGroup = makeGroup({ id: 'g-dev', name: 'Agent Loft开发' })

    expect(isOfficeManagedGroup(managed)).toBe(true)
    expect(isOfficeManagedGroup(userNamedOffice)).toBe(false)
    expect(isOfficeManagedGroup(devGroup)).toBe(false)

    expect(findOfficeManagedGroup([userNamedOffice, devGroup])).toBeNull()
    expect(findOfficeManagedGroup([userNamedOffice, managed, devGroup])).toBe(managed)
  })

  it('excludes only managedBy === "office" from Bots while keeping ordinary groups named "Office"', () => {
    const managed = makeGroup({ id: 'g-office', name: 'Office', managedBy: 'office' })
    const userNamedOffice = makeGroup({ id: 'g-user-office', name: 'Office' })
    const devGroup = makeGroup({ id: 'g-dev', name: 'Agent Loft开发' })

    expect(filterNonOfficeBotGroups([managed, userNamedOffice, devGroup])).toEqual([
      userNamedOffice,
      devGroup
    ])
  })

  it('orders the commander first while preserving the remaining members order', () => {
    const members = [{ id: 'sage' }, { id: 'fable' }, { id: 'nova' }, { id: 'kit' }]
    expect(orderOfficeMembers(members, 'fable').map((m) => m.id)).toEqual([
      'fable',
      'sage',
      'nova',
      'kit'
    ])
    expect(orderOfficeMembers(members, 'sage').map((m) => m.id)).toEqual([
      'sage',
      'fable',
      'nova',
      'kit'
    ])
    expect(orderOfficeMembers(members, 'missing').map((m) => m.id)).toEqual([
      'sage',
      'fable',
      'nova',
      'kit'
    ])
    expect(orderOfficeMembers(members, null).map((m) => m.id)).toEqual([
      'sage',
      'fable',
      'nova',
      'kit'
    ])
  })

  it('accepts optional managedBy: "office" in BotGroupSchema and rejects unknown values', () => {
    const managed = makeGroup({ managedBy: 'office' })
    const ordinary = makeGroup({})
    expect(BotGroupSchema.parse(managed).managedBy).toBe('office')
    expect(BotGroupSchema.parse(ordinary).managedBy).toBeUndefined()
    expect(() => BotGroupSchema.parse({ ...ordinary, managedBy: 'other' })).toThrow()
  })
})
