// What a window may send to tower:apply. The renderer is untrusted, so nothing reaches the reducer unparsed.
import { z } from 'zod'
import { lazyZodSchema } from '../../shared/schema/lazy-zod-schema'
import { validateTowerIntent } from '../../shared/tower/tower-intent-validation'
import type { TowerIntent } from '../../shared/tower/tower-state-contract'

const MAX_TEXT = 1024
const MAX_BOTS_PER_LISTING = 10_000
const MAX_SESSION_KEYS = 1000

/** As stored: a file written before blank ids were refused must still load, to be repaired. */
const storedId = () => z.string().min(1).max(MAX_TEXT)
/** As sent by a window: spaces alone name nothing. */
const id = () =>
  z
    .string()
    .max(MAX_TEXT)
    .refine((value) => value.trim().length > 0, 'must not be blank')
const text = () => z.string().max(MAX_TEXT)

export const towerSeatRefSchema = () =>
  z.object({
    floor: z.number().int().min(1),
    seat: z.literal([0, 1, 2, 3, 4])
  })

export const towerMemberProfileSchema = () =>
  z.object({
    name: text(),
    avatar: text().nullable(),
    avatarColor: text().nullable(),
    avatarOutfit: text().nullable()
  })

/** A stored member may have lost every key to unbind-session; a new one must bring at least one. */
export const towerSessionSourceSchema = (from: 'stored' | 'sent' = 'stored') => {
  const part = from === 'sent' ? id : storedId
  return z.object({
    kind: z.literal('session'),
    hostId: part(),
    worktreeId: part(),
    agent: part(),
    // A stored blank key is dropped by normalizeTowerState, so it must get past the schema.
    sessionKeys: z
      .array(from === 'sent' ? id() : text())
      .min(from === 'sent' ? 1 : 0)
      .max(MAX_SESSION_KEYS)
  })
}

const TowerIntentSchema = lazyZodSchema(() => {
  const seat = towerSeatRefSchema()
  return z.discriminatedUnion('type', [
    z.object({
      type: z.literal('sync-bots'),
      listing: z.object({
        hostId: id(),
        complete: z.boolean(),
        readAt: z.number().finite().positive(),
        bots: z
          .array(z.object({ botId: id(), name: text(), createdAt: z.number().finite() }))
          .max(MAX_BOTS_PER_LISTING)
      })
    }),
    z.object({
      type: z.literal('add-bot'),
      requestId: id(),
      hostId: id(),
      botId: id(),
      name: text(),
      seat: seat.optional()
    }),
    z.object({
      type: z.literal('add-session'),
      requestId: id(),
      source: towerSessionSourceSchema('sent'),
      profile: towerMemberProfileSchema(),
      role: text().nullable(),
      seat: seat.optional()
    }),
    z.object({ type: z.literal('remove'), requestId: id(), memberId: id() }),
    z.object({ type: z.literal('set-commander'), requestId: id(), memberId: id().nullable() }),
    z.object({
      type: z.literal('set-role'),
      requestId: id(),
      memberId: id(),
      role: text().nullable()
    }),
    z.object({
      type: z.literal('set-profile'),
      requestId: id(),
      memberId: id(),
      profile: towerMemberProfileSchema().partial()
    }),
    z.object({ type: z.literal('move-seat'), requestId: id(), memberId: id(), seat }),
    z.object({
      type: z.literal('bind-session'),
      requestId: id(),
      memberId: id(),
      sessionKey: id()
    }),
    z.object({
      type: z.literal('unbind-session'),
      requestId: id(),
      memberId: id(),
      sessionKey: id()
    })
  ])
})

export class TowerIntentRejected extends Error {
  constructor(detail: string) {
    super(`Invalid tower intent: ${detail}`)
    this.name = 'TowerIntentRejected'
  }
}

/**
 * Returns a copy holding only known fields, cleaned by the shared rules (duplicate session keys
 * dropped), or throws TowerIntentRejected naming the first bad field.
 */
export function parseTowerIntent(raw: unknown): TowerIntent {
  const parsed = TowerIntentSchema.safeParse(raw)
  if (parsed.success) {
    // The reducer's own rules, so the two can never disagree about what is blank.
    const valid = validateTowerIntent(parsed.data)
    if (!valid) {
      throw new TowerIntentRejected('a required id is blank')
    }
    return valid
  }
  const issue = parsed.error.issues[0]
  const path = issue?.path.join('.') || 'intent'
  throw new TowerIntentRejected(`${path}: ${issue?.message ?? 'not a tower intent'}`)
}
