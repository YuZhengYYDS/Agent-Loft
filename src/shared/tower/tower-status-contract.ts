// Living Pixel Tower: what a member is doing. Every value needs real evidence; with none, a member is idle.

export const TOWER_STATUSES = [
  'idle',
  'running',
  'thinking',
  'waiting',
  'needs-input',
  'reviewing',
  'completed',
  'failed',
  'cancelled',
  'offline'
] as const

export type TowerStatus = (typeof TOWER_STATUSES)[number]

/**
 * Highest first: what a member with several sessions shows. Offline is not ranked here; it applies only
 * when the member's host is known to be offline, and then it wins.
 */
export const TOWER_STATUS_PRIORITY: readonly TowerStatus[] = [
  'needs-input',
  'failed',
  'running',
  'thinking',
  'reviewing',
  'waiting',
  'completed',
  'cancelled',
  'idle'
]

/** Counted as "working" in the toolbar. */
export const TOWER_WORKING_STATUSES: readonly TowerStatus[] = ['running', 'thinking', 'reviewing']
