import {
  isLoftSessionId,
  type LoftSessionId
} from '../../../../../shared/agent-session/identity/loft-session-address'
import {
  clearedInto,
  readAgentSessionRecordStore,
  type AgentSessionRecordReader
} from './structured-session-lineage'

type ClearLineageReader = Pick<
  AgentSessionRecordReader,
  'listRecords' | 'lineageRevision' | 'listClearedFrom' | 'latestClearedFrom'
>

/** Address by the /clear root to preserve Runs and mail; without records, retain the supplied id. */
export function canonicalLoftSessionId(
  loftSessionId: LoftSessionId,
  store: ClearLineageReader | null = readAgentSessionRecordStore()
): LoftSessionId {
  return createCanonicalLoftSessionResolver(store)(loftSessionId)
}

/** A chat row's Agent Loft session ID: its conversation's /clear root, from one lineage index. */
export function createChatLoftSessionIdResolver(
  store: ClearLineageReader | null = readAgentSessionRecordStore()
): (sessionId: string) => string {
  const root = createCanonicalLoftSessionResolver(store)
  return (sessionId) => (isLoftSessionId(sessionId) ? root(sessionId) : sessionId)
}

/** Clear edges per lineage revision: mail checks ask per message, and must not rescan every record each time. */
const clearEdgesByRevision = new WeakMap<object, ReadonlyMap<string, string>>()

export function createCanonicalLoftSessionResolver(
  store: ClearLineageReader | null
): (id: LoftSessionId) => LoftSessionId {
  if (!store) {
    return (id) => id
  }
  if (store.latestClearedFrom) {
    return (id) =>
      canonicalLoftSessionFromPredecessor(
        id,
        (session) => store.latestClearedFrom!(session) ?? undefined
      )
  }
  if (store.listClearedFrom) {
    return (id) =>
      canonicalLoftSessionFromPredecessor(id, (session) => store.listClearedFrom!(session).at(-1))
  }
  const revision = store.lineageRevision?.()
  let clearedFrom = revision ? clearEdgesByRevision.get(revision) : undefined
  if (!clearedFrom) {
    const edges = new Map<string, string>()
    for (const record of store.listRecords()) {
      const next = clearedInto(record)
      if (next) {
        edges.set(next, record.sessionId)
      }
    }
    clearedFrom = edges
    if (revision) {
      clearEdgesByRevision.set(revision, edges)
    }
  }
  const edges = clearedFrom
  return (id) => canonicalLoftSessionFromEdges(id, edges)
}

export function canonicalLoftSessionFromEdges(
  loftSessionId: LoftSessionId,
  clearedFrom: ReadonlyMap<string, string>
): LoftSessionId {
  return canonicalLoftSessionFromPredecessor(loftSessionId, (id) => clearedFrom.get(id))
}

function canonicalLoftSessionFromPredecessor(
  loftSessionId: LoftSessionId,
  predecessor: (id: string) => string | undefined
): LoftSessionId {
  // The visited set bounds corrupt chains; valid clear lineage is acyclic.
  let root: string = loftSessionId
  const earlier = new Set([root])
  let prior = predecessor(root)
  while (prior && !earlier.has(prior)) {
    earlier.add(prior)
    root = prior
    prior = predecessor(root)
  }
  // Record ids are minted as Agent Loft session ids; one that is not cannot name the conversation.
  return isLoftSessionId(root) ? root : loftSessionId
}
