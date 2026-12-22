import type { TowerBridge } from '../../../../../shared/tower/tower-bridge-types'
import type {
  TowerIntent,
  TowerMemberProfile,
  TowerSeatRef
} from '../../../../../shared/tower/tower-state-contract'
import type { TowerActionResult, TowerActions, TowerSessionCandidate } from '../tower-view-contract'
import { TOWER_UNAVAILABLE, towerActionFailure, towerActionResult } from './tower-intent-result'
import { removeFromOffice } from './tower-remove-from-office'

export type TowerActionDeps = {
  bridge: () => TowerBridge | null
  openSession: (sessionId: string) => boolean
  openHome: (memberId: string) => boolean
  /** The bot as its host lists it now; null when it is gone. */
  botName: (ref: { hostId: string; botId: string }) => string | null
  sessionCandidate: (sessionKey: string) => TowerSessionCandidate | null
  newId: () => string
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

export function createTowerActions(deps: TowerActionDeps): TowerActions {
  const send = (intent: TowerIntent): Promise<TowerActionResult> => apply(deps.bridge(), intent)
  return {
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
    addSession: async (sessionKey, profile: TowerMemberProfile, role, seat?: TowerSeatRef) => {
      const candidate = deps.sessionCandidate(sessionKey)
      return candidate
        ? send({
            type: 'add-session',
            requestId: deps.newId(),
            source: {
              kind: 'session',
              hostId: candidate.hostId,
              worktreeId: candidate.worktreeId,
              agent: candidate.agent,
              sessionKeys: [sessionKey]
            },
            profile,
            role,
            ...(seat ? { seat } : {})
          })
        : GONE
    },
    removeFromOffice: (memberId) => removeFromOffice(deps.bridge(), memberId),
    setCommander: (memberId) => send({ type: 'set-commander', memberId }),
    setRole: (memberId, role) => send({ type: 'set-role', memberId, role }),
    setProfile: (memberId, profile) => send({ type: 'set-profile', memberId, profile }),
    moveSeat: (memberId, seat) => send({ type: 'move-seat', memberId, seat })
  }
}
