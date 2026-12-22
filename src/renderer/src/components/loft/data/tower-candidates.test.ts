import { describe, expect, it } from 'vitest'
import { applyTowerIntent, emptyTowerState } from '../../../../../shared/tower/tower-state-reducer'
import type { TowerBridge } from '../../../../../shared/tower/tower-bridge-types'
import type { TowerState } from '../../../../../shared/tower/tower-state-contract'
import { createTowerActions } from './tower-actions'
import { chatPaneKey } from '../../../../../shared/agent-session/view/chat-pane-address'
import { assignTowerSessions } from './tower-ownership'
import { towerHomeKey } from './tower-keys'
import { projectOfficeSessions } from '../office-state-model'
import { buildTowerSessionRows } from './tower-sessions'
import type { Tab } from '../../../../../shared/workspace-layout/tab-groups/tab-types'
import {
  findSessionCandidate,
  pickHomePlace,
  sessionCandidatePlaces,
  sessionCandidates,
  type TowerCandidateInputs
} from './tower-candidates'
import type { TowerSessionRow } from './tower-sessions'

function row(hostId: string, worktreeId: string, entityId: string): TowerSessionRow {
  return {
    view: {
      id: `${hostId}/${worktreeId}`,
      title: `Chat on ${hostId}`,
      kind: 'chat',
      origin: 'home',
      homeChat: false,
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
    endedTurn: null,
    finishedAt: null,
    paneKey: null,
    entityId,
    parentPaneKey: null,
    hasCard: false
  }
}

const LOCAL = row('local', 'w1', 'dup')
const REMOTE = row('runtime:r', 'w2', 'dup')

const inputsOf = (rows: TowerSessionRow[], state: TowerState): TowerCandidateInputs => ({
  state,
  bots: [],
  sessionRows: rows,
  groups: [],
  ownedIds: new Set(),
  agentLabel: (agent) => agent,
  formatEmployeeNo: String
})

function candidatesOf(
  rows: TowerSessionRow[],
  state: TowerState = emptyTowerState()
): ReturnType<typeof sessionCandidates> {
  return sessionCandidates(inputsOf(rows, state))
}

const profile = { name: 'S', avatar: null, avatarColor: null, avatarOutfit: null }

/** The office as the main process would hold it, with the real reducer behind the bridge. */
function office(): {
  state: () => TowerState
  add: (
    rows: TowerSessionRow[],
    session: { hostId: string; sessionKey: string; worktreeId: string }
  ) => Promise<unknown>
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
    retry: () => {},
    botName: () => null,
    sessionCandidate: (session) => findSessionCandidate(candidatesOf(rowsNow, state), session),
    sessionPlaces: (session) =>
      sessionCandidatePlaces(inputsOf(rowsNow, state)).get(
        towerHomeKey(session.hostId, session.sessionKey)
      ),
    newId: () => `req-${++ids}`
  })
  return {
    state: () => state,
    add: (rows, session) => {
      rowsNow = rows
      return actions.addSession(session, profile, null)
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
      await add(rows, {
        hostId,
        sessionKey: 'dup',
        worktreeId: hostId === 'local' ? 'w1' : 'w2'
      })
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
    await add([REMOTE], { hostId: 'runtime:r', sessionKey: 'dup', worktreeId: 'w2' })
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
    await expect(
      add([LOCAL], { hostId: 'runtime:r', sessionKey: 'dup', worktreeId: 'w2' })
    ).resolves.toMatchObject({
      ok: false,
      reason: 'gone'
    })
    expect(state().members).toEqual([])
  })
})

/** The raw session projection: one chat entity open in several workspaces of one host, as real rows. */
function projected(worktrees: string[]): TowerSessionRow[] {
  const { rows } = projectOfficeSessions({
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the projection reads only cards and workspaces.
    snapshot: {
      cards: [],
      workspaces: worktrees.map((worktreeId) => ({
        repoId: 'r',
        worktreeId,
        repoName: 'repo',
        worktreeName: worktreeId,
        executionHostId: 'local'
      }))
    } as never,
    bots: [],
    tabs: worktrees.map(
      (worktreeId) =>
        // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the projection reads only these fields.
        ({
          id: `tab-${worktreeId}`,
          entityId: 'dup',
          contentType: 'agent-session',
          worktreeId,
          label: 'Chat',
          createdAt: 1,
          agentSessionAgent: 'claude',
          executionHostId: 'local'
        }) as Tab
    ),
    launches: [],
    front: null
  })
  return buildTowerSessionRows(rows, new Map())
}

const KEY = chatPaneKey('dup')

describe('the same session open in several workspaces of one host', () => {
  it.each([
    ['w1 then w3', ['w1', 'w3']],
    ['w3 then w1', ['w3', 'w1']]
  ])('is one candidate, added at the place picked, and opened there (%s)', async (_name, order) => {
    const { state, add } = office()
    expect(candidatesOf(projected(order)).length).toBe(1)
    await add(projected(order), { hostId: 'local', sessionKey: KEY, worktreeId: 'w1' })
    const [member] = state().members
    expect(member.source).toMatchObject({ kind: 'session', worktreeId: 'w1' })
    const revision = state().revision
    // The rows come back in the other order: nothing is written, and the same place opens.
    const reversed = projected(order.toReversed())
    expect(state().revision).toBe(revision)
    const owned = assignTowerSessions({
      members: state().members,
      botsByRef: new Map(),
      groups: [],
      rows: reversed
    })
    const places = (owned.get(member.memberId) ?? []).map((r) => ({
      id: r.view.id,
      worktreeId: r.worktreeId,
      status: r.view.status,
      hasCard: r.hasCard
    }))
    expect(places.length).toBe(2)
    expect(pickHomePlace(places, 'w1')?.worktreeId).toBe('w1')
  })

  it.each([
    ['w3 then w4', ['w3', 'w4']],
    ['w4 then w3', ['w4', 'w3']]
  ])('is gone when the place picked has closed and several remain (%s)', async (_name, order) => {
    const { state, add } = office()
    await expect(
      add(projected(order), { hostId: 'local', sessionKey: KEY, worktreeId: 'w1' })
    ).resolves.toMatchObject({ ok: false, reason: 'gone' })
    expect(state().members).toEqual([])
  })

  it('uses the only place left when the one picked has closed', async () => {
    const { state, add } = office()
    await add(projected(['w3']), { hostId: 'local', sessionKey: KEY, worktreeId: 'w1' })
    expect(state().members[0].source).toMatchObject({ kind: 'session', worktreeId: 'w3' })
  })

  const place = (
    id: string,
    status: 'running' | 'completed' | 'failed' | 'idle',
    hasCard = true
  ): { id: string; worktreeId: string; status: typeof status; hasCard: boolean } => ({
    id,
    worktreeId: id,
    status,
    hasCard
  })

  it.each([
    ['w3 then w4', [place('w3', 'failed'), place('w4', 'idle', false)]],
    ['w4 then w3', [place('w4', 'idle', false), place('w3', 'completed')]]
  ])('opens the only place with a card, whatever its status (%s)', (_name, places) => {
    expect(pickHomePlace(places, 'w1')?.id).toBe('w3')
  })

  it('opens the strictly most urgent carded place, and none on a tie or with no card', () => {
    expect(pickHomePlace([place('w3', 'running'), place('w4', 'completed')], 'w1')?.id).toBe('w3')
    expect(pickHomePlace([place('w4', 'completed'), place('w3', 'running')], 'w1')?.id).toBe('w3')
    expect(pickHomePlace([place('w3', 'running'), place('w4', 'running')], 'w1')).toBeNull()
    expect(pickHomePlace([place('w3', 'idle', false), place('w4', 'idle', false)], 'w1')).toBeNull()
    expect(pickHomePlace([place('w3', 'running'), place('w4', 'idle', false)], 'w3')?.id).toBe('w3')
  })
})
