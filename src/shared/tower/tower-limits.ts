// Every size limit of the tower, in one place: the reducer, the IPC schema and the file reader all read these.
export { TOWER_ACCEPTED_REQUEST_LIMIT } from './tower-state-contract'

/** Characters in any one id, name, role, avatar field or session key. */
export const TOWER_TEXT_LIMIT = 1024

/** Bots in one sync-bots listing. */
export const TOWER_LISTING_BOT_LIMIT = 10_000

/** Session keys a session member may be given; a bind past it is invalid. */
export const TOWER_SESSION_KEY_WRITE_LIMIT = 32

/**
 * Session keys a stored member may hold. Above the write limit so a file from before that limit
 * reads as written: such a member can release keys but not gain any.
 */
export const TOWER_SESSION_KEY_READ_LIMIT = 1000
