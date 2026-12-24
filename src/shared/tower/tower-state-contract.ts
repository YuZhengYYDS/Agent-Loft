// Living Pixel Tower: who sits where. The main process is the only writer; every window reads the same copy.

export const TOWER_SCHEMA_VERSION = 1
export const TOWER_SEATS_PER_FLOOR = 5

/** Seats 0-2 are the back row left to right, 3-4 the front row. A floor fills in this order, so a half-empty room stays balanced. */
export const TOWER_SEAT_FILL_ORDER = [0, 2, 3, 4, 1] as const

/**
 * The bot that is commander until the owner picks one: matched by display name (case, spaces and punctuation
 * ignored) only while no commander was ever chosen, only among this computer's bots once their listing is
 * complete, and only when exactly one matches. From then on the binding is the member id.
 */
export const TOWER_DEFAULT_COMMANDER_NAME = 'Fable 5.2'

export type TowerSeatIndex = 0 | 1 | 2 | 3 | 4

/** Floors are 1-based and regular: the commander's floor is never stored. */
export type TowerSeatRef = { floor: number; seat: TowerSeatIndex }

/** A bot, named by host and id together: ids are random per host. */
export type TowerBotSource = { kind: 'bot'; hostId: string; botId: string }

/** An agent that is not a bot: its sessions in one workspace, each named by a key that survives a tab move. */
export type TowerSessionSource = {
  kind: 'session'
  hostId: string
  worktreeId: string
  agent: string
  sessionKeys: readonly string[]
}

export type TowerMemberSource = TowerBotSource | TowerSessionSource

/** Kept here only for session members; a bot's name and picture live on the bot. */
export type TowerMemberProfile = {
  name: string
  avatar: string | null
  avatarColor: string | null
  avatarOutfit: string | null
}

/** removed: the owner took it out of the office. retired: its bot no longer exists. Neither frees the employee number. */
export type TowerMemberPresence = 'active' | 'removed' | 'retired'

export type TowerMemberRecord = {
  /** Minted by the tower and never reused. Everything else may change under it. */
  memberId: string
  /** Counts up from 1 and is never reused; shown through formatTowerEmployeeNo. */
  employeeNo: number
  source: TowerMemberSource
  presence: TowerMemberPresence
  /** Null for the commander and for a member that is not active. */
  seat: TowerSeatRef | null
  /** Tried first when the member comes back, if that floor still exists and the seat is free. */
  lastSeat: TowerSeatRef | null
  joinedAt: number
  /** The name at the last sync, shown while the bot's host cannot be read. */
  lastKnownName: string
  roleOverride: string | null
  profile: TowerMemberProfile | null
}

/** How many applied requests the state remembers. */
export const TOWER_ACCEPTED_REQUEST_LIMIT = 256

/** One owner request that was applied, and the member it returned. */
export type TowerAcceptedRequest = { requestId: string; memberId: string | null }

export type TowerState = {
  schemaVersion: typeof TOWER_SCHEMA_VERSION
  /** Goes up by one on every change. */
  revision: number
  nextEmployeeNo: number
  commanderMemberId: string | null
  /**
   * When the current commander's term began, in milliseconds: set when a commander is bound (by default
   * or by the owner), null with no commander, and null for a commander bound before this was recorded.
   */
  commanderSince: number | null
  /** True once the owner set or cleared the commander, after which the default is never applied again. */
  commanderChosenByOwner: boolean
  members: readonly TowerMemberRecord[]
  /** Owner requests that were applied, oldest first, at most TOWER_ACCEPTED_REQUEST_LIMIT; the same request again leaves the state unchanged and returns the same member. */
  acceptedRequests: readonly TowerAcceptedRequest[]
  /** Per host, the read time of the newest listing in effect; the key is the hostId. */
  listingReadAt: Readonly<Record<string, number>>
}

/** One host's bots as a window sees them. Bots are retired only from a complete listing. */
export type TowerBotListing = {
  hostId: string
  complete: boolean
  /** When this window read the listing from the host, in milliseconds; a listing that is older than or equal to the newest one already in effect for that host is ignored as a whole. */
  readAt: number
  bots: readonly { botId: string; name: string; createdAt: number }[]
}

/** Every change to the tower. Each intent but sync-bots carries a requestId and takes effect once: the same requestId again changes nothing and returns the original member. */
export type TowerIntent =
  | {
      type: 'sync-bots'
      listing: TowerBotListing
      /** Sent with the Pixel Office open: only then may it replace an office file this build could not read. */
      byOwner?: boolean
    }
  | {
      type: 'add-bot'
      requestId: string
      hostId: string
      botId: string
      name: string
      seat?: TowerSeatRef
    }
  | {
      type: 'add-session'
      requestId: string
      source: TowerSessionSource
      profile: TowerMemberProfile
      role: string | null
      seat?: TowerSeatRef
    }
  | { type: 'remove'; requestId: string; memberId: string }
  | { type: 'set-commander'; requestId: string; memberId: string | null }
  | { type: 'set-role'; requestId: string; memberId: string; role: string | null }
  | {
      type: 'set-profile'
      requestId: string
      memberId: string
      profile: Partial<TowerMemberProfile>
    }
  | { type: 'move-seat'; requestId: string; memberId: string; seat: TowerSeatRef }
  | { type: 'bind-session'; requestId: string; memberId: string; sessionKey: string }
  | { type: 'unbind-session'; requestId: string; memberId: string; sessionKey: string }

/** `held`: a sync-bots the owner did not send, while the saved office could not be read. */
export type TowerIntentError = 'unknown-member' | 'seat-taken' | 'no-such-seat' | 'invalid' | 'held'

export type TowerIntentResult = {
  state: TowerState
  changed: boolean
  /** The member the intent added, restored or acted on. */
  memberId: string | null
  /** True when this intent made the building one regular floor taller. */
  addedFloor: boolean
  error: TowerIntentError | null
}

export type TowerFloorSeats = {
  floor: number
  /** TOWER_SEATS_PER_FLOOR entries: a member id or null. */
  seats: readonly (string | null)[]
}

/** Derived from the state, never stored: commanderFloor is always regularFloors + 1 and regularFloors is at least 1. */
export type TowerFloorPlan = {
  regularFloors: number
  commanderFloor: number
  /** Regular floors only, floor 1 first. */
  floors: readonly TowerFloorSeats[]
}
