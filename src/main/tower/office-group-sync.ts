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
  log?: (message: string, detail?: unknown) => void
}

export class OfficeGroupSync {
  private running: Promise<void> | null = null
  private again = false
  private disposed = false
  private heldLogged = false

  constructor(private readonly deps: OfficeGroupSyncDeps) {}

  /** Reconciles now; requests made while a pass runs fold into one more pass after it. */
  request(): Promise<void> {
    this.again = true
    this.running ??= this.drain()
    return this.running
  }

  dispose(): void {
    this.disposed = true
  }

  /** One pass: what it changed, if anything. */
  async reconcileOnce(): Promise<OfficeGroupPlan['kind']> {
    const listed = this.deps.localBotIds()
    if (!listed) {
      return 'none'
    }
    const deleting = this.deps.deleting
    const localBotIds = deleting ? new Set([...listed].filter((botId) => !deleting(botId))) : listed
    const group = findOfficeGroup(this.deps.groups())
    const plan = planOfficeGroup(wantedOfficeGroup(this.deps.towerState(), localBotIds), group)
    // An office that could not be read is not an office emptied by its owner: keep the group as
    // it is until the tower saves a real change.
    if (plan.kind !== 'none' && group && this.deps.towerFromFallback?.()) {
      if (!this.heldLogged) {
        this.heldLogged = true
        ;(this.deps.log ?? console.warn)(
          '[office] the pixel office state could not be read; keeping the Office group as it is'
        )
      }
      return 'none'
    }
    if (plan.kind !== 'none') {
      await this.deps.apply(plan)
    }
    return plan.kind
  }

  private async drain(): Promise<void> {
    let failures = 0
    try {
      while (this.again && !this.disposed) {
        this.again = false
        try {
          await this.reconcileOnce()
          failures = 0
        } catch (error) {
          failures += 1
          if (failures <= OFFICE_SYNC_RETRIES) {
            this.again = true
          } else {
            failures = 0
            ;(this.deps.log ?? console.warn)('[office] could not sync the Office group', error)
          }
        }
      }
    } finally {
      this.running = null
    }
  }
}
