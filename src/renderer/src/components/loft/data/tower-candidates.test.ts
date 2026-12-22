import { describe, expect, it } from 'vitest'
import { emptyTowerState } from '../../../../../shared/tower/tower-state-reducer'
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
    sessionKey: `chat:${entityId}`,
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

function candidatesOf(rows: TowerSessionRow[]): ReturnType<typeof sessionCandidates> {
  return sessionCandidates({
    state: emptyTowerState(),
    bots: [],
    sessionRows: rows,
    groups: [],
    ownedIds: new Set(),
    agentLabel: (agent) => agent,
    formatEmployeeNo: String
  })
}

describe('findSessionCandidate', () => {
  it.each([
    ['local first', [LOCAL, REMOTE]],
    ['remote first', [REMOTE, LOCAL]]
  ])('picks the remote chat that shares an entity id with a local one (%s)', (_name, rows) => {
    const candidates = candidatesOf(rows)
    const picked = candidates.find((c) => c.hostId === 'runtime:r')!
    const found = findSessionCandidate(candidates, picked.sessionKey)
    expect(found?.candidate.hostId).toBe('runtime:r')
    expect(found?.candidate.worktreeId).toBe('w2')
    expect(found?.sessionKey).toBe('chat:dup')
  })

  it('finds nothing once the session is gone or when two rows are the same selection', () => {
    const picked = candidatesOf([LOCAL, REMOTE])[1]
    expect(findSessionCandidate(candidatesOf([LOCAL]), picked.sessionKey)).toBeNull()
    expect(findSessionCandidate(candidatesOf([REMOTE, REMOTE]), picked.sessionKey)).toBeNull()
    expect(findSessionCandidate(candidatesOf([REMOTE]), 'chat:dup')).toBeNull()
  })
})
