import { describe, expect, it } from 'vitest'
import { applyTowerIntent, emptyTowerState } from '../../../../../shared/tower/tower-state-reducer'
import type { TowerBridge } from '../../../../../shared/tower/tower-bridge-types'
import type { TowerState } from '../../../../../shared/tower/tower-state-contract'
import { createTowerActions } from './tower-actions'
import { assignTowerSessions } from './tower-ownership'
import { findSessionCandidate, sessionCandidates } from './tower-candidates'
import type { TowerSessionRow } from './tower-sessions'

function row(hostId: string, worktreeId: string, entityId: string): TowerSessionRow {
  return {
    view: {
      id: `${hostId}/${worktreeId}`,
      title: `Chat on ${hostId}`,
      kind: 'chat',
      origin: 'home',
      status: 'idle',
      workspace: 'w',
      model: null,
      pendingQuestion: null,
      updatedAt: 1,
      active: false
    },
    sessionKey: entityId,
    hostId,
    worktreeId,
    agent: 'claude',
    task: null,
    paneKey: null,
    entityId,
    parentPaneKey: null
  }
}

const LOCAL = row('local', 'w1', 'dup')
const REMOTE = row('runtime:r', 'w2', 'dup')

function candidatesOf(
  rows: TowerSessionRow[],
  state: TowerState = emptyTowerState()
): ReturnType<typeof sessionCandidates> {
  return sessionCandidates({
    state,
    bots: [],
    sessionRows: rows,
    groups: [],
    ownedIds: new Set(),
    agentLabel: (agent) => agent,
    formatEmployeeNo: String
  })
}

const profile = { name: 'S', avatar: null, avatarColor: null, avatarOutfit: null }

/** The office as the main process would hold it, with the real reducer behind the bridge. */
function office(): {
  state: () => TowerState
  add: (rows: TowerSessionRow[], hostId: string) => Promise<unknown>
} {
  let state = emptyTowerState()
  let n = 0
  const env = { now: 1, newId: () => `m${++n}` }
  const bridge: TowerBridge = {
    apply: (intent) => {
      const out = applyTowerIntent(state, intent, env)
      state = out.state
      return Promise.resolve(out)
    },
    getState: () => Promise.resolve(state),
    onChanged: () => () => {},
    onCollabEvent: () => () => {}
  }
  let rowsNow: TowerSessionRow[] = []
  let ids = 0
  const actions = createTowerActions({
    bridge: () => bridge,
    openSession: () => false,
    openHome: () => false,
    botName: () => null,
    sessionCandidate: (session) => findSessionCandidate(candidatesOf(rowsNow, state), session),
    newId: () => `req-${++ids}`
  })
  return {
    state: () => state,
    add: (rows, hostId) => {
      rowsNow = rows
      return actions.addSession({ hostId, sessionKey: 'dup' }, profile, null)
    }
  }
}

describe('two sessions with the same key on two hosts', () => {
  it.each([
    ['local first', ['local', 'runtime:r']],
    ['remote first', ['runtime:r', 'local']]
  ])('become two members, each jumping to its own session (%s)', async (_name, order) => {
    const rows = [LOCAL, REMOTE]
    const { state, add } = office()
    for (const hostId of order) {
      await add(rows, hostId)
    }
    const members = state().members
    expect(members.map((m) => (m.source.kind === 'session' ? m.source.hostId : null))).toEqual(
      order
    )
    expect(new Set(members.map((m) => m.employeeNo)).size).toBe(2)
    expect(candidatesOf(rows, state())).toEqual([])
    const owned = assignTowerSessions({ members, botsByRef: new Map(), groups: [], rows })
    expect(members.map((m) => owned.get(m.memberId)?.map((r) => r.view.id))).toEqual(
      order.map((hostId) => [hostId === 'local' ? 'local/w1' : 'runtime:r/w2'])
    )
  })

  it('keeps the member when the same host and key moves to another workspace, and adds no candidate', async () => {
    const { state, add } = office()
    await add([REMOTE], 'runtime:r')
    const moved = row('runtime:r', 'w3', 'dup')
    expect(candidatesOf([moved], state())).toEqual([])
    const [member] = state().members
    const owned = assignTowerSessions({
      members: state().members,
      botsByRef: new Map(),
      groups: [],
      rows: [moved]
    })
    expect(owned.get(member.memberId)?.map((r) => r.view.id)).toEqual(['runtime:r/w3'])
  })

  it('refuses a session that is gone or named by only one of host and key', async () => {
    const { state, add } = office()
    await expect(add([LOCAL], 'runtime:r')).resolves.toMatchObject({ ok: false, reason: 'gone' })
    expect(state().members).toEqual([])
  })
})
