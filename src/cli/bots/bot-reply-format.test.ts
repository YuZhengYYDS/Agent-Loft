import { describe, expect, it } from 'vitest'
import { formatAttached, formatOffered, formatReply } from './bot-reply-format'

it('confirms a local text reply without promising cloud delivery', () => {
  expect(formatReply({ status: 'queued', local: true, place: 'this chat' })).toBe(
    'Queued for this chat.'
  )
})

describe('formatAttached', () => {
  it('says it, not they, when Agent Loft could not confirm one queued file', () => {
    expect(
      formatAttached({ files: 1, posts: 1, place: '#general', queued: true, unconfirmed: true })
    ).toBe(
      "The file went to the cloud service, which posts it to #general shortly. Agent Loft couldn't confirm it posted; read the thread before sending it again."
    )
  })

  it('keeps they for several queued files', () => {
    expect(
      formatAttached({ files: 2, posts: 1, place: '#general', queued: true, unconfirmed: true })
    ).toBe(
      "2 files went to the cloud service, which posts them to #general shortly. Agent Loft couldn't confirm they posted; read the thread before sending them again."
    )
  })
})

describe('formatOffered', () => {
  it('says 1 button for a reply offering one choice', () => {
    expect(formatOffered({ choices: 1, place: '#general' }).split('\n')[0]).toBe(
      'Posted to #general with 1 button.'
    )
    expect(formatOffered({ choices: 1, place: '#general', queued: true }).split('\n')[0]).toBe(
      'Sent with 1 button; the cloud service will post it to #general.'
    )
  })

  it('keeps buttons for several choices', () => {
    expect(formatOffered({ choices: 2, place: '#general' }).split('\n')[0]).toBe(
      'Posted to #general with 2 buttons.'
    )
  })
})
