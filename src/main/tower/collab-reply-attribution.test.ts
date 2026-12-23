// A reply to a bot's request is that request's result only when the reply is known to come from
// the bot that was asked and is recorded as its answer. The cases are the ones astra6.3 ran against
// PR #100 at b6c1030 and 901e309.
import { afterEach, describe, expect, it } from 'vitest'
import { runLifecycleWriteTransaction } from '../runtime/orchestration/db/lifecycle-write-transaction-runner'
import { botAnswerPayload } from '../runtime/rpc/methods/orchestration/messaging/bot-request-answer'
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
async function request(
  purpose: 'question' | 'handoff',
  fromBotId: string | null = 'a',
  asker: (db: CollabRig['db']) => string = () => address(SESSION_A)
) {
  rig = await collabRig()
  const { db, flush, events } = rig
  const record = {
    fromBotId,
    fromBotName: 'Fable',
    toBotId: 'b',
    toBotName: 'Helper',
    purpose,
    depth: 1,
    askers: [{ kind: 'owner' }],
    request: null,
    conversation: null
  }
  const admission = db.admitBotRequest({
    rootKey: 'root',
    fromBotId,
    toBotId: 'b',
    purpose,
    depth: 1,
    record: JSON.stringify(record),
    message: { from: asker(db), to: address(SESSION_B), subject: 'Asked', type: purpose }
  })
  if (admission.kind !== 'sent') {
    throw new Error('not sent')
  }
  flush()
  events.length = 0
  const original = admission.message
  return {
    ...rig,
    originalId: original.id,
    /** What the reply command stores on b's answer. */
    answer: () => botAnswerPayload(db, original),
    /** Agent Loft's own word that the request ended with no answer, written as deliverNotice does. */
    notice: (outcome: 'unanswered' | 'dropped') =>
      runLifecycleWriteTransaction(db.db, 'bot_request_notice', () => {
        db.recordBotRequestOutcome(original.id, outcome)
        return db.insertMessage({
          from: original.to_handle,
          to: original.from_handle,
          subject: 'Re: Asked',
          body: 'Helper ended its turn without answering.',
          threadId: original.thread_id ?? original.id,
          replyTo: original.id
        })
      })
  }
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
    const { db, flush, events, saves, source, originalId, answer } = await request(purpose)
    const reply = db.insertMessage({
      from: address(SESSION_B),
      to: address(SESSION_A),
      subject: 'Answered',
      replyTo: originalId,
      payload: answer()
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
    expect(saves.at(-1)).toEqual({ itemEventCursor: 0, playedIds: [originalId, reply.id] })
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
    const { db, flush, events, saves, startDispatch, originalId, answer } = await request(purpose)
    const from = sender() === 'dispatch:' ? `dispatch:${startDispatch().dispatchId}` : sender()
    flush()
    events.length = 0
    const marks = saves.length
    db.insertMessage({
      from,
      to: address(SESSION_A),
      subject: 'Answered',
      replyTo: originalId,
      payload: answer()
    })
    flush()
    expect(events).toEqual([])
    expect(saves).toHaveLength(marks)
  })

  it('is nothing when the reply is a copy of a paired computer mail, whatever its sender says', async () => {
    const { db, flush, events, originalId, answer } = await request(purpose)
    for (const [id, from] of [
      ['msg_peer_label', 'remote-peer'],
      ['msg_peer_as_b', address(SESSION_B)]
    ] as const) {
      db.insertMessage({
        id,
        from,
        to: address(SESSION_A),
        subject: 'Answered',
        replyTo: originalId,
        payload: answer()
      })
      markAsPeerMail(db, id)
    }
    flush()
    expect(events).toEqual([])
  })

  it('is nothing when nobody of the office asked', async () => {
    const { db, flush, events, originalId, answer } = await request(purpose, null)
    db.insertMessage({
      from: address(SESSION_B),
      to: address(SESSION_A),
      subject: 'Answered',
      replyTo: originalId,
      payload: answer()
    })
    flush()
    expect(events).toEqual([])
  })

  it('is nothing when b replies without the recorded answer', async () => {
    const { db, flush, events, saves, originalId } = await request(purpose)
    const marks = saves.length
    for (const payload of [
      undefined,
      '{}',
      JSON.stringify({ requestId: 'msg_other', botAnswer: {} })
    ]) {
      db.insertMessage({
        from: address(SESSION_B),
        to: address(SESSION_A),
        subject: 'Answered',
        replyTo: originalId,
        payload
      })
    }
    flush()
    expect(events).toEqual([])
    expect(saves).toHaveLength(marks)
  })

  it.each([
    ['a session', () => address(SESSION_A)],
    [
      'its run',
      (db: CollabRig['db']) =>
        `run:${db.createRun({ objective: 'ask', coordinatorHandle: null, coordinatorPaneKey: null, coordinatorOrcaSessionId: SESSION_A }).id}`
    ]
  ])('is nothing when Agent Loft tells %s that b never answered', async (_name, asker) => {
    for (const outcome of ['unanswered', 'dropped'] as const) {
      const { db, flush, events, saves, source, originalId, notice, close } = await request(
        purpose,
        'a',
        asker
      )
      const marks = saves.length
      const told = notice(outcome)
      flush()
      await source.settled()
      expect(db.getMessageById(told.id)?.reply_to).toBe(originalId)
      expect(db.getBotRequestOutcome(originalId)).toBe(outcome)
      expect(events).toEqual([])
      expect(saves).toHaveLength(marks)
      close()
      rig = null
    }
  })

  it('plays one result, from the answer, when b answers after the notice of no answer', async () => {
    const { db, flush, events, saves, source, originalId, answer, notice } = await request(purpose)
    notice('unanswered')
    flush()
    const late = db.insertMessage({
      from: address(SESSION_B),
      to: address(SESSION_A),
      subject: 'Answered late',
      replyTo: originalId,
      payload: answer()
    })
    flush()
    await source.settled()
    expect(
      events.map(({ id, kind, fromMemberId, toMemberId }) => [id, kind, fromMemberId, toMemberId])
    ).toEqual([[late.id, 'result', 'm2', 'm1']])
    expect(saves.at(-1)).toEqual({ itemEventCursor: 0, playedIds: [originalId, late.id] })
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
