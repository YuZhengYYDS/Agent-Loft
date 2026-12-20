import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import SyncDatabase from '../sqlite/sync-database'
import { migrateJournalDomainSchema } from '../native-chat/agent-session-journal/journal-domain-schema'
import {
  compressJournalWireJson,
  decompressJournalWireBlob,
  JOURNAL_COMPRESSED_WIRE_VERSION
} from '../native-chat/agent-session-journal/journal-domain-item-wire'
import { migrateJournalNames } from './journal-names-step'

const roots: string[] = []
afterEach(() => {
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true })
  }
})

const TEXT = 'Keep "orca:msg-1" and orca:other as typed, \\u00e9 and "provider":"orca" too.'
const prompt = {
  itemId: 'orca:msg-1',
  kind: 'message',
  body: { kind: 'message', role: 'user', blocks: [{ type: 'text', text: TEXT }] }
}
const boundary = {
  itemId: 'orca:stop-1',
  turnScope: { kind: 'turn', turnItemId: 'orca:msg-1' },
  body: {
    kind: 'status',
    text: 'orca · reply-boundary',
    userItemId: 'orca:msg-1',
    providerFrame: { provider: 'orca', kind: 'reply-boundary', payload: { head: '' } }
  }
}
const reply = {
  itemId: 'claude:s:u1',
  turnScope: { kind: 'turn', turnItemId: 'orca:msg-1' },
  body: { kind: 'message', role: 'assistant', blocks: [{ type: 'text', text: TEXT.repeat(40) }] }
}

/** A journal as 1.7.1 left it: schema 2, its triggers live, `orca:` ids everywhere they go. */
function legacyJournal(): string {
  const root = mkdtempSync(join(tmpdir(), 'journal-names-'))
  roots.push(root)
  const db = new SyncDatabase(join(root, 'agent-session-domain.db'))
  migrateJournalDomainSchema(db)
  db.pragma('user_version = 2')
  const item =
    db.prepare(`INSERT INTO journal_items(session_id,epoch,item_id,ordinal,revision,sequence,
    sequence_index,owner_fence,prompt,turn_item_id,payload_json,placement_json,wire_version,wire_bytes,wire_blob)
    VALUES('s','e',?,?,1,?,0,0,?,?,?,?,?,?,?)`)
  item.run(
    'orca:msg-1',
    1,
    1,
    1,
    null,
    JSON.stringify(prompt),
    '{"itemId":"orca:msg-1"}',
    null,
    null,
    null
  )
  item.run('orca:stop-1', 2, 2, 0, 'orca:msg-1', JSON.stringify(boundary), null, null, null, null)
  const wire = JSON.stringify(reply)
  const bytes = Buffer.byteLength(wire)
  item.run(
    'claude:s:u1',
    3,
    3,
    0,
    'orca:msg-1',
    wire,
    null,
    JOURNAL_COMPRESSED_WIRE_VERSION,
    bytes,
    compressJournalWireJson(wire, bytes)
  )
  db.prepare(`INSERT INTO journal_submission_attempts(session_id,epoch,message_id,attempt_sequence,
    attempt_index,current,item_id,ordinal,submitted_at,fingerprint,dispatch_state,payload_json)
    VALUES('s','e','msg-1',1,0,1,'orca:msg-1',1,1,'f','accepted',?)`).run(
    JSON.stringify({ clientMessageId: 'msg-1', providerItemId: 'orca:msg-1', text: TEXT })
  )
  db.prepare(`INSERT INTO journal_text_tail(session_id,epoch,item_id,seq,text,saved_chars,folded_chars,
    saved_hash,skeleton,turn_item_id) VALUES('s','e','orca:stop-1',1,?,0,0,'h','{}','orca:msg-1')`).run(
    TEXT
  )
  db.prepare(
    `INSERT INTO journal_events(session_id,epoch,sequence,saved_at,changes_json) VALUES('s','e',1,1,?)`
  ).run(
    JSON.stringify({
      items: [{ itemId: 'claude:s:u1' }, { itemId: 'orca:msg-1' }],
      removedItemIds: ['orca:gone']
    })
  )
  db.prepare(
    `INSERT INTO journal_item_aliases(session_id,epoch,provider_item_id,item_id) VALUES('s','e','orca:msg-1','orca:msg-1')`
  ).run()
  db.close()
  return root
}

function dump(root: string): Record<string, unknown> {
  const db = new SyncDatabase(join(root, 'agent-session-domain.db'), { readonly: true })
  const hex = (_: string, value: unknown) =>
    value instanceof Uint8Array ? Buffer.from(value).toString('hex') : value
  try {
    const out: Record<string, unknown> = {
      version: db.pragma('user_version', { simple: true }),
      triggers: db
        .prepare(`SELECT name, sql FROM sqlite_schema WHERE type='trigger' ORDER BY name`)
        .all()
    }
    for (const { name } of db.prepare(`SELECT name FROM sqlite_schema WHERE type='table'`).all()) {
      out[String(name)] = db
        .prepare(`SELECT * FROM "${String(name)}"`)
        .all()
        .map((row) => JSON.stringify(row, hex))
        .toSorted()
    }
    return out
  } finally {
    db.close()
  }
}

const run = (root: string, afterTable?: (table: string) => void) =>
  migrateJournalNames({ root, log: () => {} }, { afterTable })

describe('1.8.0/journal-item-ids', () => {
  it('renames ids and frame providers only, in one transaction a crash leaves untouched', () => {
    const root = legacyJournal()
    const before = dump(root)
    expect(() =>
      run(root, (table) => {
        if (table === 'journal_items.payload_json') {
          throw new Error('crash')
        }
      })
    ).toThrow('crash')
    expect(dump(root)).toEqual(before)

    run(root)
    const db = new SyncDatabase(join(root, 'agent-session-domain.db'), { readonly: true })
    const one = (sql: string) => db.prepare(sql).get()
    expect(db.pragma('user_version', { simple: true })).toBe(3)
    expect(
      db.prepare('SELECT item_id, turn_item_id FROM journal_items ORDER BY ordinal').all()
    ).toEqual([
      { item_id: 'loft:msg-1', turn_item_id: null },
      { item_id: 'loft:stop-1', turn_item_id: 'loft:msg-1' },
      { item_id: 'claude:s:u1', turn_item_id: 'loft:msg-1' }
    ])
    const promptJson = String(one(`SELECT payload_json AS j FROM journal_items WHERE ordinal=1`)!.j)
    expect(promptJson).toBe(JSON.stringify({ ...prompt, itemId: 'loft:msg-1' }))
    expect(
      JSON.parse(String(one(`SELECT payload_json AS j FROM journal_items WHERE ordinal=2`)!.j))
    ).toEqual({
      ...boundary,
      itemId: 'loft:stop-1',
      turnScope: { kind: 'turn', turnItemId: 'loft:msg-1' },
      body: {
        ...boundary.body,
        userItemId: 'loft:msg-1',
        providerFrame: { ...boundary.body.providerFrame, provider: 'loft' }
      }
    })
    const blob = one(`SELECT wire_blob, wire_bytes FROM journal_items WHERE ordinal=3`)!
    expect(
      JSON.parse(decompressJournalWireBlob(blob.wire_blob as Uint8Array, Number(blob.wire_bytes))!)
    ).toEqual({
      ...reply,
      turnScope: { kind: 'turn', turnItemId: 'loft:msg-1' }
    })
    expect(
      one(
        `SELECT item_id, provider_item_id, json_extract(payload_json,'$.text') AS text FROM journal_submission_attempts`
      )
    ).toEqual({
      item_id: 'loft:msg-1',
      provider_item_id: 'loft:msg-1',
      text: TEXT
    })
    // Rows the triggers derive moved with their item instead of being dropped.
    expect(one(`SELECT item_id, turn_item_id, text FROM journal_text_tail`)).toEqual({
      item_id: 'loft:stop-1',
      turn_item_id: 'loft:msg-1',
      text: TEXT
    })
    expect(db.prepare(`SELECT item_id FROM journal_delivered_prompts`).all()).toEqual([
      { item_id: 'loft:msg-1' }
    ])
    expect(JSON.parse(String(one(`SELECT changes_json AS j FROM journal_events`)!.j))).toEqual({
      items: [{ itemId: 'claude:s:u1' }, { itemId: 'loft:msg-1' }],
      removedItemIds: ['loft:gone']
    })
    expect(one(`SELECT provider_item_id, item_id FROM journal_item_aliases`)).toEqual({
      provider_item_id: 'loft:msg-1',
      item_id: 'loft:msg-1'
    })
    expect(dump(root).triggers).toEqual(before.triggers)
    db.close()

    const after = dump(root)
    run(root)
    expect(dump(root)).toEqual(after)
  })
})
