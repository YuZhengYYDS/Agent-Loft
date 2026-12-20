import { LOFT_STORED_VALUES } from '../../loft-persisted-names'

/** A recipe whose workspace is a linked worktree Agent Loft creates on the VM (the default). */
export const LOFT_WORKTREE_CHECKOUT_MODE = LOFT_STORED_VALUES.ephemeralVmCheckoutMode
/** A recipe result that pairs with `agent-loft serve` on the VM instead of direct SSH. */
export const LOFT_SERVER_CONNECTION_TYPE = LOFT_STORED_VALUES.ephemeralVmConnectionType
