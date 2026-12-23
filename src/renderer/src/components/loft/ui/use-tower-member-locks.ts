import { useEffect, useMemo, useRef, useState } from 'react'
import type { TowerActionResult, TowerActions } from '../tower-view-contract'
import { runWithFinally } from './tower-presentation'

const BUSY_RESULT: TowerActionResult = { ok: false, reason: 'unavailable', message: null }

/**
 * Serializes per-member mutations so rapid A-B-A clicks cannot queue conflicting
 * requests while an earlier mutation for that member is still in flight.
 */
export function useTowerMemberActionLocks(
  actions: TowerActions,
  currentCommanderId: string | null
): {
  lockedActions: TowerActions
  pendingMemberIds: ReadonlySet<string>
} {
  const pendingRef = useRef(new Set<string>())
  const commanderRef = useRef(currentCommanderId)
  const [pendingMemberIds, setPendingMemberIds] = useState<ReadonlySet<string>>(() => new Set())

  useEffect(() => {
    commanderRef.current = currentCommanderId
  }, [currentCommanderId])

  const lockedActions = useMemo<TowerActions>(() => {
    const runLocked = async (
      memberIds: readonly string[],
      task: () => Promise<TowerActionResult>
    ): Promise<TowerActionResult> => {
      const unique = [...new Set(memberIds.filter(Boolean))]
      if (unique.some((id) => pendingRef.current.has(id))) {
        return BUSY_RESULT
      }
      for (const id of unique) {
        pendingRef.current.add(id)
      }
      setPendingMemberIds(new Set(pendingRef.current))
      return runWithFinally(task, () => {
        for (const id of unique) {
          pendingRef.current.delete(id)
        }
        setPendingMemberIds(new Set(pendingRef.current))
      })
    }

    return {
      retry: actions.retry,
      openSession: (sessionId) => actions.openSession(sessionId),
      openHome: (memberId) => actions.openHome(memberId),
      addBot: (bot, seat) => actions.addBot(bot, seat),
      addSession: (session, profile, role, seat) =>
        actions.addSession(session, profile, role, seat),
      setRole: (memberId, role) => runLocked([memberId], () => actions.setRole(memberId, role)),
      setProfile: (memberId, profile) =>
        runLocked([memberId], () => actions.setProfile(memberId, profile)),
      moveSeat: (memberId, seat) => runLocked([memberId], () => actions.moveSeat(memberId, seat)),
      removeFromOffice: (memberId) =>
        runLocked([memberId], () => actions.removeFromOffice(memberId)),
      setCommander: (memberId) => {
        const lockIds: string[] = []
        if (memberId) {
          lockIds.push(memberId)
        }
        if (commanderRef.current) {
          lockIds.push(commanderRef.current)
        }
        return runLocked(lockIds, () => actions.setCommander(memberId))
      }
    }
  }, [actions])

  return { lockedActions, pendingMemberIds }
}
