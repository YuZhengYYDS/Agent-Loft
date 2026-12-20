import { describe, expect, it } from 'vitest'
import SyncDatabase from '../sqlite/sync-database'
import { migrateSqliteSchema } from '../sqlite/sqlite-schema-write-floor'
import { LEGACY_ACTOR_KIND } from '../../shared/legacy/orca-persisted-names'
import { BOT_ITEMS_MIGRATIONS } from './bot-items-schema'

describe('bot items step 9: item actor kind', () => {
  it('renames only the actor kind of 1.7.x events, once', () => {
    const db = new SyncDatabase(':memory:')
    migrateSqliteSchema(db, BOT_ITEMS_MIGRATIONS.slice(0, 8))
    const insert = db.prepare(
      `INSERT INTO item_events (item_uid, kind, actor, data, action, created_at)
       VALUES ('u1', 'created', ?, '{}', 1, 1)`
    )
    insert.run(JSON.stringify({ kind: LEGACY_ACTOR_KIND, why: 'waiting check back' }))
    insert.run(JSON.stringify({ kind: 'bot', botId: 'b1' }))
    insert.run(JSON.stringify({ kind: 'owner', note: LEGACY_ACTOR_KIND }))
    insert.run('not json')
    migrateSqliteSchema(db, BOT_ITEMS_MIGRATIONS)
    const actors = () =>
      db.prepare('SELECT actor FROM item_events ORDER BY id').all() as { actor: string }[]
    const after = actors()
    expect(after.map((row) => row.actor)).toEqual([
      JSON.stringify({ kind: 'loft', why: 'waiting check back' }),
      JSON.stringify({ kind: 'bot', botId: 'b1' }),
      JSON.stringify({ kind: 'owner', note: LEGACY_ACTOR_KIND }),
      'not json'
    ])
    expect(db.pragma('user_version', { simple: true })).toBe(BOT_ITEMS_MIGRATIONS.length)
    migrateSqliteSchema(db, BOT_ITEMS_MIGRATIONS)
    expect(actors()).toEqual(after)
    db.close()
  })
})
