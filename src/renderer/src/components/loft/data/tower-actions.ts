import type { TowerBridge } from '../../../../../shared/tower/tower-bridge-types'
import type {
  TowerIntent,
  TowerMemberProfile,
  TowerSeatRef
} from '../../../../../shared/tower/tower-state-contract'
import type { TowerActionResult, TowerActions, TowerSessionCandidate } from '../tower-view-contract'
import { TOWER_UNAVAILABLE, towerActionFailure, towerActionResult } from './tower-intent-result'
import { resolveSessionPlace } from './tower-candidates'
import { removeFromOffice } from './tower-remove-from-office'

export type TowerActionDeps = {
  bridge: () => TowerBridge | null
  openSession: (sessionId: string) => boolean
  openHome: (memberId: string) => boolean
  /** The bot as its host lists it now; null when it is gone. */
  botName: (ref: { hostId: string; botId: string }) => string | null
  sessionCandidate: (session: {
    hostId: string
    sessionKey: string
  }) => TowerSessionCandidate | null
  /** The workspaces the session is open in now, resolved again at submit. */
  sessionPlaces: (session: { hostId: string; sessionKey: string }) => readonly string[] | undefined
  newId: () => string
  /** Reads the tower state again; does nothing unless the last round ended unreadable. */
  retry: () => void
}

async function apply(bridge: TowerBridge | null, intent: TowerIntent): Promise<TowerActionResult> {
  if (!bridge) {
    return TOWER_UNAVAILABLE
  }
  try {
    return towerActionResult(await bridge.apply(intent))
  } catch (error) {
    return towerActionFailure(error)
  }
}

const GONE: TowerActionResult = { ok: false, reason: 'gone', message: null }

type TowerIntentBody = TowerIntent extends infer I
  ? I extends unknown
    ? Omit<I, 'requestId'>
    : never
  : never

export function createTowerActions(deps: TowerActionDeps): TowerActions {
  // Every call has its own request id and reaches the bridge in the order it was made; the reducer makes repeats safe.
  const send = (body: TowerIntentBody): Promise<TowerActionResult> =>
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the body plus its id is the intent
    apply(deps.bridge(), { ...body, requestId: deps.newId() } as TowerIntent)
  return {
    retry: () => deps.retry(),
    openSession: (sessionId) => deps.openSession(sessionId),
    openHome: (memberId) => deps.openHome(memberId),
    addBot: async (bot, seat?: TowerSeatRef) => {
      const name = deps.botName(bot)
      return name === null
        ? GONE
        : send({
            type: 'add-bot',
            hostId: bot.hostId,
            botId: bot.botId,
            name,
            ...(seat ? { seat } : {})
          })
    },
    addSession: async (
      session: { hostId: string; sessionKey: string; worktreeId: string },
      profile: TowerMemberProfile,
      role,
      seat?: TowerSeatRef
    ) => {
      const found = deps.sessionCandidate(session)
      // Resolved again now: the place may have moved or closed since the candidate was drawn.
      const worktreeId = resolveSessionPlace(deps.sessionPlaces(session), session.worktreeId)
      return found && worktreeId !== null
        ? send({
            type: 'add-session',
            source: {
              kind: 'session',
              hostId: found.hostId,
              worktreeId,
              agent: found.agent,
              sessionKeys: [session.sessionKey]
            },
            profile,
            role,
            ...(seat ? { seat } : {})
          })
        : GONE
    },
    removeFromOffice: (memberId) => removeFromOffice(deps.bridge(), memberId, deps.newId()),
    setCommander: (memberId) => send({ type: 'set-commander', memberId }),
    setRole: (memberId, role) => send({ type: 'set-role', memberId, role }),
    setProfile: (memberId, profile) => send({ type: 'set-profile', memberId, profile }),
    moveSeat: (memberId, seat) => send({ type: 'move-seat', memberId, seat })
  }
}
