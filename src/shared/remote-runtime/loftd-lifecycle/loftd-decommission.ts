import type { OrcadManagedRefusal } from './loftd-managed-runtime'
import type { OrcadDaemonRetirementVerdict } from './loftd-stop-request'

export type OrcadDecommissionResult =
  | {
      outcome: 'decommissioned'
      version: string
      /** The daemon's fate: `retired`, or kept with its terminals (`live`/`unverifiable`). */
      retirement: OrcadDaemonRetirementVerdict
    }
  | OrcadManagedRefusal
