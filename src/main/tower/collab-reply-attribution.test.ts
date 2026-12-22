// A reply to a bot's request is that request's result only when the reply is known to come from
// the bot that was asked. The cases are the ones astra6.3 ran against PR #100 at b6c1030.
import { afterEach, describe, expect, it } from 'vitest'
import {
  address,
  collabRig,
  SESSION_A,
  SESSION_B,
  SESSION_C,
  type CollabRig
} from './collab-source.test-fixture'

let rig: CollabRig | null = null
afterEach(() => {
  rig?.close()
  rig = null
})

/** Bot a asks bot b through a bot request; the request itself has already played. */
async function request(purpose: 'question' | 'handoff', fromBotId: string | null = 'a') {
  rig = await collabRig()
  const { db, flush, events } = rig
  const admission = db.admitBotRequest({
    rootKey: 'root',
    fromBotId,
    toBotId: 'b',
    purpose,
    depth: 1,
    record: '{}',
    message: { from: address(SESSION_A), to: address(SESSION_B), subject: 'Asked', type: purpose }
  })
  if (admission.kind !== 'sent') {
    throw new Error('not sent')
  }
  flush()
  events.length = 0
  return { ...rig, originalId: admission.message.id }
}

function markAsPeerMail(db: CollabRig['db'], messageId: string): void {
  db.db
    .prepare(
      `INSERT INTO peer_mail_messages (message_id, conversation_id, sender_label, remote_party)
       VALUES (?, 'conversation', 'remote-peer', NULL)`
    )
    .run(messageId)
}

describe.each(['question', 'handoff'] as const)('a reply to a bot %s', (purpose) => {
  it('is a result from b to a when b itself replies', async () => {
    const { db, flush, events, saves, source, originalId } = await request(purpose)
    const reply = db.insertMessage({
      from: address(SESSION_B),
      to: address(SESSION_A),
      subject: 'Answered',
      replyTo: originalId
    })
    flush()
    await source.settled()
    expect(
      events.map(({ id, kind, fromMemberId, toMemberId, title }) => [
        id,
        kind,
        fromMemberId,
        toMemberId,
        title
      ])
    ).toEqual([[reply.id, 'result', 'm2', 'm1', 'Answered']])
    expect(saves.at(-1)).toEqual({ playedIds: [originalId, reply.id] })
  })

  it.each([
    ['a worker mailbox', () => 'dispatch:'],
    ['a terminal worker', () => 'term_worker'],
    ['the owner', () => 'owner'],
    ['an unknown sender', () => 'invalid-QA'],
    ['the asking bot itself', () => address(SESSION_A)],
    ['another bot', () => address(SESSION_C)],
    ['a session of no bot', () => 'agent_loft_session_id:44444444-4444-4444-8444-444444444444']
  ])('is nothing when %s replies', async (_name, sender) => {
    const { db, flush, events, saves, startDispatch, originalId } = await request(purpose)
    const from = sender() === 'dispatch:' ? `dispatch:${startDispatch().dispatchId}` : sender()
    flush()
    events.length = 0
    const marks = saves.length
    db.insertMessage({ from, to: address(SESSION_A), subject: 'Answered', replyTo: originalId })
    flush()
    expect(events).toEqual([])
    expect(saves).toHaveLength(marks)
  })

  it('is nothing when the reply is a copy of a paired computer mail, whatever its sender says', async () => {
    const { db, flush, events, originalId } = await request(purpose)
    for (const [id, from] of [
      ['msg_peer_label', 'remote-peer'],
      ['msg_peer_as_b', address(SESSION_B)]
    ] as const) {
      db.insertMessage({
        id,
        from,
        to: address(SESSION_A),
        subject: 'Answered',
        replyTo: originalId
      })
      markAsPeerMail(db, id)
    }
    flush()
    expect(events).toEqual([])
  })

  it('is nothing when nobody of the office asked', async () => {
    const { db, flush, events, originalId } = await request(purpose, null)
    db.insertMessage({
      from: address(SESSION_B),
      to: address(SESSION_A),
      subject: 'Answered',
      replyTo: originalId
    })
    flush()
    expect(events).toEqual([])
  })
})

it('plays nothing for paired computer mail that replies to nothing', async () => {
  rig = await collabRig()
  const { db, flush, events } = rig
  db.insertMessage({
    id: 'msg_peer_plain',
    from: address(SESSION_A),
    to: address(SESSION_B),
    subject: 'Question from elsewhere',
    type: 'question'
  })
  markAsPeerMail(db, 'msg_peer_plain')
  flush()
  expect(events).toEqual([])
})
