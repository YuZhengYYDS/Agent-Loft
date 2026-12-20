/** Desktop main publishes managed-server actions for runtime RPC; headless hosts without a registry advertise none. */
import type {
  LoftdManagedPastLiveTerminals,
  LoftdManagedCancelStopResult,
  LoftdManagedDeployResult,
  LoftdManagedForgetResult,
  LoftdManagedRecoveryResult,
  LoftdManagedRollbackResult,
  LoftdManagedRuntimeStatus,
  LoftdManagedStopResult
} from '../../../../shared/remote-runtime/loftd-lifecycle/loftd-managed-runtime'

export type ManagedServerActions = {
  /** `terminalCensus: false` reports terminals as uncounted instead of asking the server. */
  status: (
    selector: string,
    options?: { terminalCensus?: boolean }
  ) => Promise<LoftdManagedRuntimeStatus>
  update: (
    selector: string,
    force: boolean,
    pastLiveTerminals?: LoftdManagedPastLiveTerminals,
    /** With force, accepts that terminals orcad runs itself end when the census cannot count them. */
    endInProcessTerminals?: boolean
  ) => Promise<LoftdManagedDeployResult>
  rollback: (selector: string) => Promise<LoftdManagedRollbackResult>
  /** `acceptChangedState` restores the snapshot over state a rejected build changed. */
  recover: (selector: string, acceptChangedState?: boolean) => Promise<LoftdManagedRecoveryResult>
  stop: (selector: string) => Promise<LoftdManagedStopResult>
  cancelStop: (selector: string) => Promise<LoftdManagedCancelStopResult>
  forget: (selector: string) => Promise<LoftdManagedForgetResult>
  /** Forget only while another saved entry still manages the same server. */
  forgetRedundant: (selector: string) => Promise<LoftdManagedForgetResult>
}

let registered: ManagedServerActions | null = null

export function registerManagedServerActions(actions: ManagedServerActions | null): void {
  registered = actions
}

export function getManagedServerActions(): ManagedServerActions | null {
  return registered
}
