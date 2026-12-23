// Keeps the Office group equal to the pixel office: after every tower change, every group change and
// once at start. The tower is the only source; a pass that finds nothing to change writes nothing.
import type { BotGroup } from '../../shared/bots/bot-group'
import type { TowerState } from '../../shared/tower/tower-state-contract'
import {
  findOfficeGroup,
  planOfficeGroup,
  wantedOfficeGroup,
  type OfficeGroupPlan
} from './office-group-plan'

/** A pass that fails (a group changed under it, a bot left mid-edit) is tried again this often. */
const OFFICE_SYNC_RETRIES = 3

export type OfficeGroupSyncDeps = {
  towerState: () => TowerState
  /** Null while this host's bots are off or not read yet: nothing is changed then. */
  localBotIds: () => ReadonlySet<string> | null
  /** A bot being deleted has left its groups but is still listed until its record goes: never add it back. */
  deleting?: (botId: string) => boolean
  groups: () => readonly BotGroup[]
  /** True while the tower is the empty state a missing or unusable file gave, not a saved office. */
  towerFromFallback?: () => boolean
  apply: (plan: Exclude<OfficeGroupPlan, { kind: 'none' }>) => Promise<unknown>
  /** The joining bots whose session would not start, by id with each one's error, when that is why
   *  `apply` failed. */
  couldNotStart?: (error: unknown) => ReadonlyMap<string, unknown>
  log?: (message: string, detail?: unknown) => void
}

export class OfficeGroupSync {
  private running: Promise<void> | null = null
  private again = false
  private disposed = false
  private heldLogged = false
  /** Bots that could not start when they were to join, left out until the next request. */
  private readonly heldOut = new Set<string>()
  private retryHeldOut = false
  private readonly loggedHeldOut = new Set<string>()

  constructor(private readonly deps: OfficeGroupSyncDeps) {}

  /** Reconciles now; requests made while a pass runs fold into one more pass after it. */
  request(): Promise<void> {
    this.again = true
    this.retryHeldOut = true
    this.running ??= this.drain()
    return this.running
  }

  dispose(): void {
    this.disposed = true
  }

  /** One pass: what it changed, if anything. A joining bot that cannot start is left out, so the
   *  rest of the change (other members, the replier, the name) still lands, in one write. */
  async reconcileOnce(): Promise<OfficeGroupPlan['kind']> {
    for (;;) {
      const plan = this.plan()
      if (plan.kind === 'none') {
        return 'none'
      }
      try {
        await this.deps.apply(plan)
        return plan.kind
      } catch (error) {
        if (!this.holdOut(plan, error)) {
          throw error
        }
      }
    }
  }

  private plan(): OfficeGroupPlan {
    const listed = this.deps.localBotIds()
    if (!listed) {
      return { kind: 'none' }
    }
    const group = findOfficeGroup(this.deps.groups())
    const members = new Set(group?.members.map((member) => member.botId))
    const deleting = this.deps.deleting
    // A member is never held out: leaving or staying must not wait on a start.
    const localBotIds = new Set(
      [...listed].filter(
        (botId) => !deleting?.(botId) && (members.has(botId) || !this.heldOut.has(botId))
      )
    )
    const plan = planOfficeGroup(wantedOfficeGroup(this.deps.towerState(), localBotIds), group)
    // An office that could not be read is not an office emptied by its owner: keep the group as
    // it is until the tower saves a real change.
    if (plan.kind !== 'none' && group && this.deps.towerFromFallback?.()) {
      if (!this.heldLogged) {
        this.heldLogged = true
        this.log(
          '[office] the pixel office state could not be read; keeping the Office group as it is'
        )
      }
      return { kind: 'none' }
    }
    return plan
  }

  /** Holds out the joining bots `error` names as unable to start; false when it names none. */
  private holdOut(plan: Exclude<OfficeGroupPlan, { kind: 'none' }>, error: unknown): boolean {
    const members = new Set(
      plan.kind === 'update'
        ? findOfficeGroup(this.deps.groups())?.members.map((member) => member.botId)
        : []
    )
    const failed = [...(this.deps.couldNotStart?.(error) ?? [])].filter(
      ([botId]) => plan.botIds.includes(botId) && !members.has(botId) && !this.heldOut.has(botId)
    )
    if (failed.length === 0) {
      return false
    }
    const unlogged: string[] = []
    for (const [botId, cause] of failed) {
      this.heldOut.add(botId)
      const line = `${botId} (${startFailureReason(cause)})`
      if (!this.loggedHeldOut.has(line)) {
        this.loggedHeldOut.add(line)
        unlogged.push(line)
      }
    }
    if (unlogged.length > 0) {
      this.log(`[office] left out of the Office group until they can start: ${unlogged.join(', ')}`)
    }
    return true
  }

  private log(message: string, detail?: unknown): void {
    ;(this.deps.log ?? console.warn)(message, ...(detail === undefined ? [] : [detail]))
  }

  private async drain(): Promise<void> {
    let failures = 0
    try {
      while (this.again && !this.disposed) {
        this.again = false
        // A new request tries held-out bots again: an agent installed or a delete finished since.
        if (this.retryHeldOut) {
          this.retryHeldOut = false
          this.heldOut.clear()
        }
        try {
          await this.reconcileOnce()
          failures = 0
        } catch (error) {
          failures += 1
          if (failures <= OFFICE_SYNC_RETRIES) {
            this.again = true
          } else {
            failures = 0
            this.log('[office] could not sync the Office group', error)
          }
        }
      }
    } finally {
      this.running = null
    }
  }
}

const ABSOLUTE_PATH = /(^|[\s"'(=:])(?:[A-Za-z]:[\\/]|[\\/]|~[\\/])[^\s"'()]*/g

/** Why a bot could not start, for the log: a refusal's code, else the error's own words with any
 *  path taken out. */
function startFailureReason(cause: unknown): string {
  const words = cause instanceof Error ? `${cause.name}: ${cause.message}` : String(cause)
  const reason = words.replace(ABSOLUTE_PATH, '$1<path>').trim()
  const code = refusalCode(cause)
  return code ? `${reason} [${code}]` : reason
}

/** The code of a refused agent session (`BotSessionRefusedError`), if `cause` is one. */
function refusalCode(cause: unknown): string | undefined {
  const data = typeof cause === 'object' && cause !== null && 'data' in cause ? cause.data : null
  const refusal =
    typeof data === 'object' && data !== null && 'refusal' in data ? data.refusal : null
  const code =
    typeof refusal === 'object' && refusal !== null && 'code' in refusal ? refusal.code : null
  return typeof code === 'string' ? code : undefined
}
