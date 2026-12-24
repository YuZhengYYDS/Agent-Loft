// @vitest-environment happy-dom
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { publishBotGroups } from '@/lib/bot-group-catalog-snapshot'
import { mascotAvatar } from '../../../../shared/bot-avatar'
import type { Bot } from '../../../../shared/bot-types'
import type { BotGroup } from '../../../../shared/bots/bot-group'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../shared/execution-host/execution-host'
import type { TowerBridge } from '../../../../shared/tower/tower-bridge-types'
import {
  TOWER_SCHEMA_VERSION,
  type TowerMemberRecord,
  type TowerState
} from '../../../../shared/tower/tower-state-contract'
import { OFFICE_ROSTER_SYNC_HOLD_MS, useOfficeRoster } from './use-office-roster'

function makeBot(id: string, name: string): Bot {
  return {
    id,
    name,
    hostId: LOCAL_EXECUTION_HOST_ID,
    folder: id,
    folderWorkspaceId: `fw-${id}`,
    agent: 'claude',
    avatar: mascotAvatar('A1'),
    paused: false,
    notifications: { needsPermission: true, taskComplete: true, couldNotFinish: true },
    members: [],
    slack: null,
    linear: null,
    github: null,
    chatSessionId: `chat-${id}`,
    createdAt: 1,
    updatedAt: 1
  }
}

function makeBotMember(
  memberId: string,
  employeeNo: number,
  botId: string,
  name: string,
  presence: TowerMemberRecord['presence'] = 'active'
): TowerMemberRecord {
  return {
    memberId,
    employeeNo,
    source: { kind: 'bot', hostId: LOCAL_EXECUTION_HOST_ID, botId },
    presence,
    seat: presence === 'active' ? { floor: 1, seat: 0 } : null,
    lastSeat: null,
    joinedAt: employeeNo,
    lastKnownName: name,
    roleOverride: null,
    profile: null
  }
}

function makeGroup(botIds: readonly string[], replyBotId: string | null): BotGroup {
  return {
    id: 'group-office',
    name: 'Office',
    hostId: LOCAL_EXECUTION_HOST_ID,
    revision: 1,
    folder: 'group-office',
    folderWorkspaceId: 'fw-group-office',
    createdAt: 1,
    members: botIds.map((botId) => ({ botId, sessionId: `sess-${botId}` })),
    replyMode: replyBotId ? { kind: 'bot', botId: replyBotId } : { kind: 'mentions' },
    managedBy: 'office'
  }
}

function makeTower(
  revision: number,
  members: readonly TowerMemberRecord[],
  commanderMemberId: string | null
): TowerState {
  return {
    schemaVersion: TOWER_SCHEMA_VERSION,
    revision,
    nextEmployeeNo: members.length + 1,
    commanderMemberId,
    commanderSince: commanderMemberId ? 1 : null,
    commanderChosenByOwner: true,
    members,
    acceptedRequests: [],
    listingReadAt: {}
  }
}

describe('useOfficeRoster bounded sync hold and shared snapshot', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    publishBotGroups([], 'local')
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('holds newly added local tower bots until group sync catches up, and converges after hold expires on failed sync', async () => {
    const bots = [makeBot('fable', 'Fable 5.2'), makeBot('quill', 'Quill'), makeBot('orla', 'Orla')]
    const listeners = new Set<(state: TowerState) => void>()
    let state = makeTower(1, [makeBotMember('m-fable', 1, 'fable', 'Fable 5.2')], 'm-fable')
    const bridge: TowerBridge = {
      getState: async () => state,
      apply: async () => ({
        state,
        changed: false,
        memberId: null,
        addedFloor: false,
        error: null
      }),
      onChanged: (listener) => {
        listeners.add(listener)
        return () => listeners.delete(listener)
      },
      onCollabEvent: () => () => {}
    }
    vi.stubGlobal('api', { tower: bridge })

    const emit = (next: TowerState): void => {
      state = next
      listeners.forEach((listener) => listener(next))
    }

    const { result, rerender } = renderHook(
      ({ group }: { group: BotGroup }) => useOfficeRoster(group, bots),
      { initialProps: { group: makeGroup(['fable'], 'fable') } }
    )

    await act(async () => {
      await Promise.resolve()
    })
    expect(result.current.roster.peopleCount).toBe(1)
    expect(result.current.roster.notInChat).toEqual([])

    // Tower adds Quill ~500 ms before group catches up: held out of notInChat and peopleCount.
    act(() => {
      emit(
        makeTower(
          2,
          [
            makeBotMember('m-fable', 1, 'fable', 'Fable 5.2'),
            makeBotMember('m-quill', 2, 'quill', 'Quill')
          ],
          'm-fable'
        )
      )
    })
    expect(result.current.roster.peopleCount).toBe(1)
    expect(result.current.roster.notInChat).toEqual([])
    expect(result.current.roster.inChat.map((e) => e.bot.id)).toEqual(['fable'])

    // Group catches up 500 ms later: Quill enters inChat atomically with no duplicate faces.
    act(() => {
      vi.advanceTimersByTime(500)
    })
    rerender({ group: makeGroup(['fable', 'quill'], 'fable') })
    expect(result.current.roster.peopleCount).toBe(2)
    expect(result.current.roster.notInChat).toEqual([])
    expect(result.current.roster.inChat.map((e) => e.bot.id)).toEqual(['fable', 'quill'])

    // Failed/left-out sync for Orla: held initially, then converges into notInChat once bounded hold expires.
    act(() => {
      emit(
        makeTower(
          3,
          [
            makeBotMember('m-fable', 1, 'fable', 'Fable 5.2'),
            makeBotMember('m-quill', 2, 'quill', 'Quill'),
            makeBotMember('m-orla', 3, 'orla', 'Orla')
          ],
          'm-fable'
        )
      )
    })
    expect(result.current.roster.notInChat).toEqual([])
    expect(result.current.roster.peopleCount).toBe(2)

    act(() => {
      vi.advanceTimersByTime(OFFICE_ROSTER_SYNC_HOLD_MS)
    })
    expect(result.current.roster.notInChat).toEqual([
      { memberId: 'm-orla', employeeNo: 3, name: 'Orla', reason: 'not-synced' }
    ])
    expect(result.current.roster.peopleCount).toBe(3)

    // A second consumer mounting (e.g. tab switch back to Office) reads shared tower state synchronously.
    const second = renderHook(() => useOfficeRoster(makeGroup(['fable', 'quill'], 'fable'), bots))
    expect(second.result.current.towerState?.revision).toBe(3)
    expect(second.result.current.roster.peopleCount).toBe(3)
  })

  it('holds a deleted local bot when group updates before tower retires it', async () => {
    const bots = [makeBot('fable', 'Fable 5.2'), makeBot('quill', 'Quill')]
    const initialGroup = makeGroup(['fable', 'quill'], 'fable')
    publishBotGroups([initialGroup], 'local')
    const listeners = new Set<(state: TowerState) => void>()
    const state = makeTower(
      1,
      [
        makeBotMember('m-fable', 1, 'fable', 'Fable 5.2'),
        makeBotMember('m-quill', 2, 'quill', 'Quill')
      ],
      'm-fable'
    )
    const bridge: TowerBridge = {
      getState: async () => state,
      apply: async () => ({
        state,
        changed: false,
        memberId: null,
        addedFloor: false,
        error: null
      }),
      onChanged: (listener) => {
        listeners.add(listener)
        return () => listeners.delete(listener)
      },
      onCollabEvent: () => () => {}
    }
    vi.stubGlobal('api', { tower: bridge })

    const { result, rerender } = renderHook(
      ({ group }: { group: BotGroup }) => useOfficeRoster(group, bots),
      { initialProps: { group: initialGroup } }
    )
    await act(async () => {
      await Promise.resolve()
    })
    expect(result.current.roster.peopleCount).toBe(2)

    // Group drops Quill on bots.delete ~23 ms before tower:sync-bots retires Quill.
    const nextGroup = makeGroup(['fable'], 'fable')
    act(() => {
      publishBotGroups([nextGroup], 'local')
    })
    rerender({ group: nextGroup })
    expect(result.current.roster.inChat.map((e) => e.bot.id)).toEqual(['fable'])
    expect(result.current.roster.notInChat).toEqual([])
    expect(result.current.roster.peopleCount).toBe(1)
  })
})
