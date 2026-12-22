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

type TowerIntentBody = TowerIntent extends infer I
  ? I extends unknown
    ? Omit<I, 'requestId'>
    : never
  : never

export function createTowerActions(deps: TowerActionDeps): TowerActions {
  // The same action asked again while it runs is the same click: it shares the one request and its id.
  const inFlight = new Map<string, Promise<TowerActionResult>>()
  const once = (
    key: string,
    start: () => Promise<TowerActionResult>
  ): Promise<TowerActionResult> => {
    const running = inFlight.get(key)
    if (running) {
      return running
    }
    const request = start().finally(() => inFlight.delete(key))
    inFlight.set(key, request)
    return request
  }
  const send = (body: TowerIntentBody): Promise<TowerActionResult> =>
    once(JSON.stringify(body), () =>
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the body plus its id is the intent
      apply(deps.bridge(), { ...body, requestId: deps.newId() } as TowerIntent)
    )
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
    removeFromOffice: (memberId) =>
      once(`remove:${memberId}`, () => removeFromOffice(deps.bridge(), memberId, deps.newId())),
    setCommander: (memberId) => send({ type: 'set-commander', memberId }),
    setRole: (memberId, role) => send({ type: 'set-role', memberId, role }),
    setProfile: (memberId, profile) => send({ type: 'set-profile', memberId, profile }),
    moveSeat: (memberId, seat) => send({ type: 'move-seat', memberId, seat })
  }
}
