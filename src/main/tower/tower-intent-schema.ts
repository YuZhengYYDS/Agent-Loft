// What a window may send to tower:apply. The renderer is untrusted, so nothing reaches the reducer unparsed.
import { z } from 'zod'
import { lazyZodSchema } from '../../shared/schema/lazy-zod-schema'
import type { TowerIntent } from '../../shared/tower/tower-state-contract'

const MAX_TEXT = 1024
const MAX_BOTS_PER_LISTING = 10_000
const MAX_SESSION_KEYS = 1000

const id = () => z.string().min(1).max(MAX_TEXT)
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

export const towerSessionSourceSchema = () =>
  z.object({
    kind: z.literal('session'),
    hostId: id(),
    worktreeId: id(),
    agent: id(),
    sessionKeys: z.array(id()).max(MAX_SESSION_KEYS)
  })

const TowerIntentSchema = lazyZodSchema(() => {
  const seat = towerSeatRefSchema()
  return z.discriminatedUnion('type', [
    z.object({
      type: z.literal('sync-bots'),
      listing: z.object({
        hostId: id(),
        complete: z.boolean(),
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
      source: towerSessionSourceSchema(),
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

/** Returns a copy holding only known fields, or throws TowerIntentRejected naming the first bad field. */
export function parseTowerIntent(raw: unknown): TowerIntent {
  const parsed = TowerIntentSchema.safeParse(raw)
  if (parsed.success) {
    return parsed.data
  }
  const issue = parsed.error.issues[0]
  const path = issue?.path.join('.') || 'intent'
  throw new TowerIntentRejected(`${path}: ${issue?.message ?? 'not a tower intent'}`)
}
