import type {
  LoftUninstallFinishAction,
  LoftUninstallPlan,
  LoftUninstallRunStepArgs
} from '../../../shared/uninstall/loft-uninstall-types'

export type LoftUninstallApi = {
  /** Read-only: what the cleanup would change on this machine. */
  getPlan: () => Promise<LoftUninstallPlan>
  /** Runs one step and returns the whole plan with that step's entries updated. */
  runStep: (args: LoftUninstallRunStepArgs) => Promise<LoftUninstallPlan>
  finish: (action: LoftUninstallFinishAction) => Promise<void>
}
