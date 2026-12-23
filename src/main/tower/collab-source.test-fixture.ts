// A real orchestration database, a real tower service and the collaboration source between them.
// Bots a (commander) and b are members m1 and m2; bot c exists but is not in the office.
import { vi } from 'vitest'
import { createLoftSessionId } from '../../shared/agent-session/identity/loft-session-address'
import type { TowerCollabEvent } from '../../shared/tower/tower-collab-contract'
import { emptyTowerState } from '../../shared/tower/tower-state-reducer'
import { OrchestrationDb } from '../runtime/orchestration/db/orchestration-db'
import type { TowerCollabMarks } from './collab-marks'
import { setTowerCollabObserver } from './collab-orchestration-hook'
import { TowerCollabSource, type TowerCollabSourceDeps } from './collab-source'
import { TowerService } from './tower-service'

export const SESSION_A = createLoftSessionId(() => '11111111-1111-4111-8111-111111111111')
export const SESSION_B = createLoftSessionId(() => '22222222-2222-4222-8222-222222222222')
export const SESSION_C = createLoftSessionId(() => '33333333-3333-4333-8333-333333333333')
export const address = (sessionId: string): string => `agent_loft_session_id:${sessionId}`

const HOMES: Record<string, string> = { [SESSION_A]: 'a', [SESSION_B]: 'b', [SESSION_C]: 'c' }
const BOTS = [
  { id: 'a', name: 'Fable' },
  { id: 'b', name: 'Helper' },
  { id: 'c', name: 'Outsider' }
]

export type CollabRig = Awaited<ReturnType<typeof collabRig>>

export async function collabRig(
  options: { listening?: () => boolean; deps?: Partial<TowerCollabSourceDeps> } = {}
) {
  const db = new OrchestrationDb(':memory:')
  const events: TowerCollabEvent[] = []
  const saves: TowerCollabMarks[] = []
  const logs: string[] = []
  const deferred: (() => void)[] = []
  const counts = { resolutions: 0 }
  let members = 0
  const tower = new TowerService(emptyTowerState(), {
    storage: { save: async () => undefined },
    broadcast: () => undefined,
    newId: () => `m${++members}`
  })
  for (const bot of BOTS.slice(0, 2)) {
    await tower.apply({
      type: 'add-bot',
      requestId: `add-${bot.id}`,
      hostId: 'local',
      botId: bot.id,
      name: bot.name
    })
  }
  vi.spyOn(tower, 'publishCollabEvent').mockImplementation((event) => void events.push(event))
  const listening = options.listening ?? (() => true)
  const source = await TowerCollabSource.open({
    tower,
    bots: {
      bots: () => BOTS,
      groupMemberBot: () => null,
      homeChatBot: (sessionId) => {
        counts.resolutions++
        return HOMES[sessionId] ?? null
      }
    },
    marks: {
      load: async () => ({ itemEventCursor: 0, playedIds: [] }),
      save: async (marks) => void saves.push(marks)
    },
    items: async () => null,
    listening,
    listeningCycle: () => (listening() ? 1 : null),
    defer: (run) => deferred.push(run),
    retry: (run) => deferred.push(run),
    log: (message) => void logs.push(message),
    ...options.deps
  })
  setTowerCollabObserver({
    wanted: listening,
    observe: (observed, observation) => source.observe(observed, observation)
  })
  return {
    db,
    tower,
    source,
    events,
    saves,
    logs,
    deferred,
    counts,
    /** One turn of the deferred queue: what was queued before it, not what it queues. */
    flush: () => deferred.splice(0).forEach((run) => run()),
    startDispatch: () => {
      const task = db.createTask({ runId: 'run_legacy_local', spec: 'Do it', taskTitle: 'Build' })
      const { dispatch } = db.createStartingWorkerDispatch({
        creator: { kind: 'session', loftSessionId: SESSION_A },
        maxDepth: 10,
        taskId: task.id,
        startOptions: { agent: 'codex' }
      })
      return { taskId: task.id, dispatchId: dispatch.id }
    },
    close: () => {
      setTowerCollabObserver(null)
      db.close()
    }
  }
}
