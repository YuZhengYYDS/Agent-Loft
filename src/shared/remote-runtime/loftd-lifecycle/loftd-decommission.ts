import type { LoftdManagedRefusal } from './loftd-managed-runtime'
import type { LoftdDaemonRetirementVerdict } from './loftd-stop-request'

export type LoftdDecommissionResult =
  | {
      outcome: 'decommissioned'
      version: string
      /** The daemon's fate: `retired`, or kept with its terminals (`live`/`unverifiable`). */
      retirement: LoftdDaemonRetirementVerdict
    }
  | LoftdManagedRefusal
