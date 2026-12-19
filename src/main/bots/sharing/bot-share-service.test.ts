import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { BOT_PACKAGE_NEWER_ERROR } from '../../../shared/bots/bot-package'
import { BOT_SHARE_ERRORS } from '../../../shared/bots/bot-share-errors'
import {
  SKILL_CLOUD_UNCODED_ERROR,
  SkillCloudRequestError
} from '../../skills/cloud/skill-cloud-request-error'
import { makeTestBot } from '../bot.test-fixture'
import { useBotToolCredentialsRoot } from '../bot-tool-credentials'
import { BotShareCandidates } from './bot-package-export'
import { botShareCloudRefusal, BotShareClient } from './bot-share-client'
import { classifyBotShareReviewFailure } from './bot-share-receive'
import { BotShareService } from './bot-share-service'
import { readBotShareable } from './bot-share-sources'

let root: string

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'orca-bot-share-service-test-'))
  useBotToolCredentialsRoot(join(root, 'credentials'))
})

afterEach(async () => {
  useBotToolCredentialsRoot(null)
  await rm(root, { recursive: true, force: true })
})

// STA-16989: an older pick that finished late replaced the newer pick's preview, which then expired.
it("never lets an older build's preview replace the newer one's", async () => {
  const bot = makeTestBot({ id: '3f2b6c1e-8d4a-4b7e-9c1f-5a6d7e8f9a0b', name: 'Release notes' })
  const home = join(root, 'home')
  await mkdir(home, { recursive: true })
  await writeFile(join(home, 'SOUL.md'), '# Release notes\n')
  const shareable = await readBotShareable({ bot, home, automations: [] })
  let finishOlder: () => void = () => {}
  const olderRead = new Promise<void>((resolve) => {
    finishOlder = resolve
  })
  let reads = 0
  const candidates = new BotShareCandidates(join(root, 'candidates'))
  const service = new BotShareService({
    // Local-only builds never ask the cloud for the package id.
    client: new BotShareClient({
      auth: async () => {
        throw new Error('not signed in')
      }
    }),
    candidates,
    readShareable: async () => {
      reads += 1
      if (reads === 1) {
        await olderRead
      }
      return shareable
    }
  })
  try {
    const older = service.prepare(bot, {}, { localOnly: true })
    const newer = await service.prepare(bot, {}, { localOnly: true })

    finishOlder()

    await expect(older).rejects.toThrow(BOT_SHARE_ERRORS.prepareAgain)
    expect(candidates.get(newer.candidate.candidateId)).not.toBeNull()
  } finally {
    await candidates.dispose()
  }
})

it('classifies receive failures by category while leaving unknown, existing, and sharer errors alone', () => {
  for (const error of [
    new SkillCloudRequestError(408, SKILL_CLOUD_UNCODED_ERROR, 'Request timeout'),
    new SkillCloudRequestError(425, SKILL_CLOUD_UNCODED_ERROR, 'Too early'),
    new SkillCloudRequestError(429, 'skill_rate_limit_exceeded', 'Too many requests'),
    new SkillCloudRequestError(503, 'skill_download_disabled', 'Downloads disabled'),
    new SkillCloudRequestError(502, SKILL_CLOUD_UNCODED_ERROR, 'The skill Cloud request failed.'),
    new Error('skill-download-transport-failed'),
    Object.assign(new Error('skill-download-transport-failed'), { statusCode: 408 }),
    Object.assign(new Error('skill-download-transport-failed'), { statusCode: 425 }),
    Object.assign(new Error('skill-download-transport-failed'), { statusCode: 429 }),
    Object.assign(new Error('skill-download-transport-failed'), { statusCode: 503 }),
    new Error('skill-cloud-request-timeout'),
    new TypeError('fetch failed'),
    new Error('net::ERR_PROXY_CONNECTION_FAILED'),
    new Error('net::ERR_CERT_AUTHORITY_INVALID'),
    new Error('Proxy settings are invalid'),
    Object.assign(new TypeError('fetch failed'), {
      cause: Object.assign(new Error('self-signed'), { code: 'DEPTH_ZERO_SELF_SIGNED_CERT' })
    })
  ]) {
    const mapped = classifyBotShareReviewFailure(error)
    expect(mapped instanceof Error ? mapped.message : '').toBe(BOT_SHARE_ERRORS.unreachable)
  }

  const newer = new Error(BOT_PACKAGE_NEWER_ERROR)
  expect(classifyBotShareReviewFailure(newer)).toBe(newer)

  for (const cause of [
    Object.assign(new Error('skill-download-transport-failed'), { statusCode: 403 }),
    Object.assign(new Error('skill-download-transport-failed'), { statusCode: 400 }),
    ...[
      'skill-download-size-mismatch',
      'skill-download-size-limit',
      'skill-download-archive-digest-mismatch',
      'skill-download-content-type-invalid',
      'skill-download-origin-rejected',
      'skill-download-url-rejected',
      'skill-download-grant-expired',
      'bot-package-invalid',
      'bot-package-digest-mismatch',
      'bot-package-identity-mismatch',
      'bot-package-transport-invalid',
      'bot-package-soul-invalid',
      'bot-package-undeclared-part',
      'skill-package-tar-truncated',
      'skill-package-file-digest-mismatch'
    ].map((code) => new Error(code))
  ]) {
    const mapped = classifyBotShareReviewFailure(cause)
    expect(mapped instanceof Error ? mapped.message : '').toBe(BOT_SHARE_ERRORS.packageInvalid)
  }

  // Unknown, local disk, and existing share codes stay untouched.
  for (const error of [
    new SkillCloudRequestError(400, 'skill_share_request_invalid', 'Bad request'),
    new Error('skill-download-write-failed'),
    new Error('skill-package-extraction-write-failed'),
    Object.assign(new Error('disk full'), { code: 'ENOSPC' }),
    new Error('unexpected failure'),
    new Error(BOT_SHARE_ERRORS.unavailable)
  ]) {
    expect(classifyBotShareReviewFailure(error)).toBe(error)
  }

  // Sharer-side cloud refusal mapping stays unchanged for 429/5xx/fetch errors.
  const rateLimited = new SkillCloudRequestError(429, 'skill_rate_limit_exceeded', 'Slow down')
  const serverError = new SkillCloudRequestError(503, 'skill_download_disabled', 'Unavailable')
  const fetchError = new TypeError('fetch failed')
  expect(botShareCloudRefusal(rateLimited)).toBe(rateLimited)
  expect(botShareCloudRefusal(serverError)).toBe(serverError)
  expect(botShareCloudRefusal(fetchError)).toBe(fetchError)
  const disabled = botShareCloudRefusal(
    new SkillCloudRequestError(503, 'skill_package_bot_sharing_disabled', 'Disabled')
  )
  expect(disabled instanceof Error ? disabled.message : '').toBe(BOT_SHARE_ERRORS.unavailable)
})
