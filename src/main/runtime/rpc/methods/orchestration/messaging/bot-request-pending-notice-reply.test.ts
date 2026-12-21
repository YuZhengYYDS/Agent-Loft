import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createOrchestrationRpcHarness } from '../rpc-test-harness'
import {
  DOCS_CHAT,
  RANGER_THREAD,
  RANGER_CHAT,
  DOCS_THREAD,
  caller,
  WORKER,
  dispatchWorker,
  serveLiveChats,
  setupBotMail
} from './bot-recipient.test-fixture'
import { tellSenderNotStarted } from './bot-request-sender-notice'
import { resolveBareOrchestrationRecipient } from './recipient-routing'
import { replyFollowUp, chatReader, refusedReplyFollowUp } from './reply-follow-up'
import { testLoftSessionId } from '../../../../../../shared/agent-session/identity/loft-session-address-test-fixture'
import { setStructuredAgentSessionHost } from '../../../../../native-chat/agent-session-wire/host/structured-agent-session-registry'

// The pending notice's advice must start the failed chat's turn when its sender follows it, from
// whichever mailbox Agent Loft's own routing delivered the notice to.

vi.mock(
  '../../../../../bots/bot-session-tabs',
  async () => (await import('./bot-recipient.test-fixture')).botSessionTabsMock
)
vi.mock(
  '../../../../../bots/bot-chat-session',
  async () => (await import('./bot-recipient.test-fixture')).botChatSessionMock
)
vi.mock(
  '../../../../../bots/bot-chat-mail-hold',
  async () => (await import('./bot-recipient.test-fixture')).botChatMailHoldMock
)
vi.mock(
  '../../../../../bots/bot-chat-status-line',
  async () => (await import('./bot-recipient.test-fixture')).botChatStatusLineMock
)

const legacyDocs = `orca_session_id:${DOCS_CHAT}`
const docsChat = `agent_loft_session_id:${DOCS_CHAT}`
const harness = createOrchestrationRpcHarness()
let mail: ReturnType<typeof setupBotMail>

beforeEach(() => {
  mail = setupBotMail(harness)
  serveLiveChats()
})
afterEach(() => {
  setStructuredAgentSessionHost(null)
  vi.restoreAllMocks()
  harness.cleanup()
})

/** `sender` asks Docs, Docs's chat never starts for it, and the notice goes where Agent Loft routes it. */
async function notStartedNotice(sender: string, mailbox = docsChat, storedTo = docsChat) {
  const asked = await mail.sent(sender, { to: 'bot:Docs', type: 'question', body: 'b' })
  const request = mail.db.getMessageById(asked.message.id)!
  expect(request.to_handle).toBe(docsChat)
  const raw = () =>
    mail.db.db.prepare('SELECT to_handle FROM messages WHERE id = ?').get(request.id)
  expect(raw()?.to_handle).toBe(docsChat)
  if (storedTo !== docsChat) {
    mail.db.db.prepare('UPDATE messages SET to_handle = ? WHERE id = ?').run(storedTo, request.id)
  }
  const held = {
    mailbox_handle: mailbox,
    message_id: request.id,
    session_id: DOCS_CHAT,
    operation_id: 'op-1',
    minted_at_ms: 1
  }
  expect(mail.db.reserveStructuredMailSend(held)).toBe(true)
  const tell = (sessionId: string, operationId: string) =>
    tellSenderNotStarted(
      mail.runtime,
      mail.db,
      { ...request, to_handle: storedTo },
      { sessionId, operationId },
      { card: false }
    )
  expect(tell(DOCS_THREAD, 'op-1')).toBe('skipped')
  expect(tell(DOCS_CHAT, 'wrong')).toBe('skipped')
  expect(tell(DOCS_CHAT, 'op-1')).toBe('told')
  expect(tell(DOCS_CHAT, 'op-1')).toBe('skipped')
  expect(mail.db.getStructuredMailSends(docsChat)).toEqual([held])
  expect(raw()?.to_handle).toBe(storedTo)
  const row = mail.db.db
    .prepare('SELECT id FROM messages WHERE from_handle = ? AND id != ?')
    .get(docsChat, request.id)
  const notice = mail.db.getMessageById(row && 'id' in row ? String(row.id) : '')!
  expect(notice.body).toContain('reply to this message')
  return { request, notice }
}

/** The sender follows the notice: its banner offers a reply, and the reply wakes Docs's chat. */
async function replyPromptsDocs(
  sender: string,
  request: { id: string },
  notice: { id: string; to_handle: string }
) {
  const noticeId = notice.id
  const reader = chatReader(mail.db, sender)
  expect(replyFollowUp(mail.runtime, mail.db, mail.db.getMessageById(noticeId)!, reader)).toBe(
    undefined
  )
  vi.mocked(mail.runtime.notifyMessageArrived).mockClear()
  await mail.reply(sender, { id: noticeId, body: 'still need this' })

  const prompt = mail.db.getAllMessagesForHandle(docsChat).find((m) => m.body === 'still need this')
  // Sent from the mailbox the notice reached, as any reply is.
  expect(prompt?.from_handle).toBe(notice.to_handle)
  expect(mail.runtime.notifyMessageArrived).toHaveBeenCalledWith(docsChat, prompt!.type)
  // The request stays open and unread, so that turn hands it over.
  expect(mail.db.getMessageById(request.id)?.read).toBe(0)
  expect(mail.db.getBotRequestOutcome(request.id)).toBeNull()
}

it('a chat replies to the notice in its own mailbox', async () => {
  const { request, notice } = await notStartedNotice(RANGER_THREAD)
  expect(notice.to_handle).toBe(`agent_loft_session_id:${RANGER_THREAD}`)
  await replyPromptsDocs(RANGER_THREAD, request, notice)
})

it('a chat coordinating a Run replies to the notice in its Run mailbox', async () => {
  const run = mail.db.createRun({
    objective: 'Ranger run',
    coordinatorHandle: null,
    coordinatorPaneKey: null,
    coordinatorOrcaSessionId: testLoftSessionId(RANGER_THREAD)
  })
  const { request, notice } = await notStartedNotice(RANGER_THREAD)
  expect(notice.to_handle).toBe(`run:${run.id}`)
  await replyPromptsDocs(RANGER_THREAD, request, notice)
})

it('a worker replies to the notice in its Dispatch mailbox', async () => {
  const dispatch = dispatchWorker(mail.db)
  const { request, notice } = await notStartedNotice(WORKER)
  expect(notice.to_handle).toBe(`dispatch:${dispatch.id}`)
  await replyPromptsDocs(WORKER, request, notice)
})

it.each([
  [legacyDocs, docsChat],
  [docsChat, legacyDocs],
  [legacyDocs, legacyDocs]
])('claims %s for a request stored at %s only once', async (mailbox, stored) => {
  const { request, notice } = await notStartedNotice(RANGER_THREAD, mailbox, stored)
  expect(notice.to_handle).toBe(`agent_loft_session_id:${RANGER_THREAD}`)
  await replyPromptsDocs(RANGER_THREAD, request, notice)
})

it('allows a current caller to reply to an old notice but refuses unrelated parties', async () => {
  const { notice } = await notStartedNotice(RANGER_THREAD, legacyDocs)
  const old = `orca_session_id:${RANGER_THREAD}`
  const identity = { ...caller(RANGER_THREAD), address: notice.to_handle }
  const refused = (to: string) =>
    refusedReplyFollowUp(
      mail.runtime,
      mail.db,
      { ...notice, to_handle: to },
      {
        identity,
        sessionId: RANGER_THREAD
      }
    )
  expect(refused(old)).toBeNull()
  for (const wrong of [
    old + 'x',
    'chat:' + old,
    'x' + old,
    old + '.',
    'run:missing',
    'dispatch:missing',
    `orca_session_id:${RANGER_CHAT}`,
    `orca_session_id:${DOCS_THREAD}`
  ]) {
    expect(refused(wrong)).not.toBeNull()
  }
  mail.db.db
    .prepare('UPDATE messages SET to_handle = ?, from_handle = ? WHERE id = ?')
    .run(old, legacyDocs, notice.id)
  for (const other of [RANGER_CHAT, DOCS_THREAD, WORKER]) {
    await expect(mail.reply(other, { id: notice.id, body: 'forged' })).rejects.toMatchObject({
      code: 'bot_reply_not_yours'
    })
  }
  expect(mail.db.getMessageById(notice.id)?.read).toBe(0)
  expect(mail.db.getAllMessagesForHandle(docsChat).some((m) => m.body === 'forged')).toBe(false)
  await harness.call(
    'orchestration.reply',
    { id: notice.id, body: 'current' },
    {
      runtime: mail.runtime,
      orchestrationCaller: identity
    }
  )
  expect(
    mail.db.db.prepare('SELECT from_handle, to_handle FROM messages WHERE body = ?').get('current')
  ).toEqual({ from_handle: identity.address, to_handle: docsChat })
  expect(
    mail.db.db.prepare('SELECT to_handle FROM messages WHERE id = ?').get(notice.id)?.to_handle
  ).toBe(old)
})

it('resolves the same active worker in either direction without stealing another mailbox', async () => {
  const { db } = mail
  const dispatch = dispatchWorker(db)
  const old = `orca_session_id:${WORKER}`
  const current = `agent_loft_session_id:${WORKER}`
  const owners = (address: string) => db.getActiveDispatchMailboxOwners(address).map((d) => d.id)
  expect(owners(current)).toEqual([dispatch.id])
  expect(db.getActiveDispatchForIdentity(current)?.id).toBe(dispatch.id)
  expect(owners(current + 'x')).toEqual([])
  expect(owners('chat:' + current)).toEqual([])
  expect(owners(docsChat)).toEqual([])
  const extra = db.createTask({ runId: dispatch.run_id, spec: 'other' })
  expect(() =>
    db.createDispatchContext({
      taskId: extra.id,
      assigneeHandle: current,
      creator: { kind: 'system' },
      maxDepth: 8
    })
  ).toThrow(/active dispatch/)
  expect(
    resolveBareOrchestrationRecipient({
      db,
      runtime: mail.runtime,
      handle: current,
      explicitRunId: 'wrong-run'
    })
  ).toMatchObject({ ok: false, code: 'recipient_run_mismatch' })
  db.db
    .prepare('UPDATE dispatch_contexts SET assignee_handle = ? WHERE id = ?')
    .run(current, dispatch.id)
  expect(owners(old)).toEqual([dispatch.id])
  expect(db.getActiveDispatchForIdentity(old)?.id).toBe(dispatch.id)
  const { request, notice } = await notStartedNotice(WORKER, legacyDocs)
  expect(notice.to_handle).toBe(`dispatch:${dispatch.id}`)
  await expect(mail.reply(RANGER_CHAT, { id: notice.id, body: 'forged' })).rejects.toMatchObject({
    code: 'bot_reply_not_yours'
  })
  await replyPromptsDocs(WORKER, request, notice)
})

it('keeps historical Run ownership scoped to the same session and Run', () => {
  const { db } = mail
  const run = db.createRun({
    objective: 'old run',
    coordinatorHandle: null,
    coordinatorPaneKey: null
  })
  db.rememberRunCoordinatorHandle(run.id, legacyDocs)
  expect(db.getRunMailboxOwnerIdsForHandle(docsChat)).toEqual([run.id])
  expect(db.getRunMailboxOwnerIdsForHandle(docsChat + 'x')).toEqual([])
  db.rememberRunCoordinatorHandle(run.id, docsChat)
  expect(db.getRunMailboxOwnerIdsForHandle(legacyDocs)).toEqual([run.id])
})

it('does not let another chat of the same bot answer a Run notice', async () => {
  const run = mail.db.createRun({
    objective: 'same bot, other chat',
    coordinatorHandle: null,
    coordinatorPaneKey: null,
    coordinatorOrcaSessionId: testLoftSessionId(RANGER_THREAD)
  })
  const { notice } = await notStartedNotice(RANGER_THREAD, legacyDocs)
  expect(notice.to_handle).toBe(`run:${run.id}`)
  await expect(mail.reply(RANGER_CHAT, { id: notice.id, body: 'forged' })).rejects.toMatchObject({
    code: 'bot_reply_not_yours'
  })
  expect(mail.db.getMessageById(notice.id)?.read).toBe(0)
})
