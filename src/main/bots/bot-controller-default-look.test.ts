import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { closeTestStores, createStore, testState } from '../persistence/persistence-test-harness'
import type { Store } from '../persistence/loading-store/store'
import { PICKABLE_BOT_MASCOT_IDS, mascotAvatar, type BotMascotId } from '../../shared/bot-avatar'
import type { Bot } from '../../shared/bot-types'
import { DEFAULT_BOT_AVATAR_COLOR } from '../../shared/bots/bot-avatar-color'
import { wornBotOutfit } from '../../shared/bots/bot-avatar-outfit'
import { makeTestBot } from '../../shared/bots/bot.test-fixture'
import { proposalCreateParams } from '../../shared/bots/bot-proposal'
import { BotCreate } from '../../shared/rpc-contract/bots-lifecycle-params'
import { BotRemoteOfferCreateParams } from '../../shared/rpc-contract/bot-remote-offer-params'
import { avatarMascotId, standInMascotId } from '../../shared/tower/tower-stand-in-mascot'
import { RuntimeProjectGroupController } from '../runtime/repositories/runtime-project-group-controller'
import { BotController } from './bot-controller'
import { botsRootFolder, localBotHomeFilesystem } from './bot-home'

const osHome = vi.hoisted(() => ({ dir: '' }))
vi.mock('node:os', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  homedir: () => osHome.dir
}))
vi.mock('electron', () => ({ app: { getPath: () => testState.dir } }))
vi.mock('../ssh/config/ssh-config-parser', () => ({
  loadUserSshConfig: vi.fn(() => []),
  sshConfigHostsToTargets: vi.fn(() => [])
}))
vi.mock('../telemetry/client', () => ({ track: vi.fn() }))

type Look = Pick<Bot, 'avatar' | 'avatarColor' | 'avatarOutfit'>

/** What is drawn: written out here, apart from the code under test. */
const drawn = (bot: Look): string =>
  [
    avatarMascotId(bot.avatar),
    (bot.avatarColor ?? DEFAULT_BOT_AVATAR_COLOR).toLowerCase(),
    wornBotOutfit(bot.avatarOutfit)
  ].join('|')

describe("a new bot's look, as saved", () => {
  let store: Store
  let bots: BotController

  beforeEach(() => {
    testState.dir = mkdtempSync(join(tmpdir(), 'loft-bots-profile-'))
    osHome.dir = mkdtempSync(join(tmpdir(), 'loft-bots-home-'))
    store = createStore()
    const projectGroups = new RuntimeProjectGroupController({
      getStore: () => store,
      resolveRepo: vi.fn(),
      notifyReposChanged: vi.fn(),
      resolveFolderConnectionId: () => null,
      teardownFolderWorkspacePtys: vi.fn(async () => undefined),
      acquireFileWatcherRemoval: vi.fn(async () => ({ finish: async () => undefined })),
      cleanupRemovedFolderWorkspaceState: vi.fn(),
      emitWorktreeLifecycle: vi.fn()
    })
    bots = new BotController({
      getStore: () => store,
      notifyBotsWritten: vi.fn(),
      createFolderWorkspace: async (input) =>
        (await projectGroups.createFolderWorkspace(input)).folderWorkspace,
      deleteFolderWorkspace: vi.fn(async () => undefined),
      deleteBotAutomations: vi.fn(async () => undefined),
      leaveBotGroups: vi.fn(async () => {}),
      botsRoot: () => botsRootFolder(),
      slackIconsRoot: () => join(testState.dir, 'bot-slack-icons'),
      filesystem: localBotHomeFilesystem,
      forgetBot: vi.fn()
    })
  })

  afterEach(async () => {
    await closeTestStores()
    rmSync(testState.dir, { recursive: true, force: true })
    rmSync(osHome.dir, { recursive: true, force: true })
  })

  const wearing = (avatar: string, look: Partial<Look> = {}, tag = ''): Bot => {
    const key = `${avatar.replace(':', '-')}${tag}`
    return makeTestBot({
      id: `has-${key}`,
      name: `Has ${key}`,
      folder: `has-${key}`,
      folderWorkspaceId: `fw-${key}`,
      avatar,
      ...look
    })
  }
  const plain = (ids: readonly BotMascotId[]): Bot[] => ids.map((id) => wearing(mascotAvatar(id)))
  const twins = (bot: Look): string[] =>
    store
      .getBotsIncludingPending()
      .filter((other) => other !== bot && drawn(other) === drawn(bot))
      .map((other) => other.name)
  const proposer = wearing('mascot:B1')
  /** The request a bot's card sends when its Create button is pressed, for a host that takes suggestions. */
  const cardCreate = (name: string, mascot: BotMascotId, offerId: string) => ({
    ...BotCreate.parse(
      proposalCreateParams({ name, purpose: 'Sample.', mascot }, 'claude', {
        templatePackages: true,
        mascotSuggested: true
      })
    ),
    fromOffer: { botId: proposer.id, offerId }
  })

  it('makes a card-created bot unlike every bot when each mascot is already worn plain', async () => {
    store.saveBot(...plain(PICKABLE_BOT_MASCOT_IDS))
    for (const [index, mascot] of PICKABLE_BOT_MASCOT_IDS.entries()) {
      const made = await bots.createFromOffer(
        cardCreate(`Proposed ${index}`, mascot, `card-${index}`)
      )
      expect(twins(made.bot!)).toEqual([])
      expect(made.bot!.avatar).not.toBe('mascot:S2')
    }
    const again = await bots.createFromOffer(cardCreate('Proposed 0', 'A1', 'card-0'))
    expect(again.existing).toBe(true)
  })

  it('keeps a card suggestion only while no bot, saved or being made, is drawn as it', async () => {
    store.saveBot(proposer)
    const kept = await bots.createFromOffer(cardCreate('Unchanged', 'E2', 'card-kept'))
    expect(kept.bot).toMatchObject({ avatar: 'mascot:E2' })
    expect(kept.bot!.avatarColor ?? kept.bot!.avatarOutfit).toBeUndefined()

    // The first card's bot now wears E2: a second card with the same suggestion moves off it.
    const second = await bots.createFromOffer(cardCreate('Second card', 'E2', 'card-second'))
    expect(avatarMascotId(second.bot!.avatar)).not.toBe('E2')
    expect(twins(second.bot!)).toEqual([])

    store.saveBotOfferDraft(wearing('mascot:F2', {}, '-pending'))
    const third = await bots.createFromOffer(cardCreate('Third card', 'F2', 'card-third'))
    expect(avatarMascotId(third.bot!.avatar)).not.toBe('F2')
    expect(twins(third.bot!)).toEqual([])
  })

  it('counts an unknown mascot id as the stand-in it is drawn as', async () => {
    const standIn = standInMascotId('Z9')
    store.saveBot(
      ...plain(PICKABLE_BOT_MASCOT_IDS.filter((id) => id !== standIn)),
      wearing('mascot:Z9')
    )
    const made = await bots.create({ name: 'After a newer version' })
    expect(twins(made)).toEqual([])
    const suggested = await bots.createFromOffer(cardCreate('Suggested stand-in', standIn, 'card'))
    expect(twins(suggested.bot!)).toEqual([])
  })

  it('keeps the color or outfit the caller gave and draws the rest around it', async () => {
    store.saveBot(...plain(PICKABLE_BOT_MASCOT_IDS))
    const colored = await bots.create({ name: 'Sky', avatarColor: DEFAULT_BOT_AVATAR_COLOR })
    expect(colored.avatarColor).toBe(DEFAULT_BOT_AVATAR_COLOR)
    expect(twins(colored)).toEqual([])

    store.saveBot(
      ...PICKABLE_BOT_MASCOT_IDS.map((id) =>
        wearing(mascotAvatar(id), { avatarOutfit: 'tie' }, '-tie')
      )
    )
    const dressed = await bots.create({ name: 'Tie', avatarOutfit: 'tie' })
    expect(dressed.avatarOutfit).toBe('tie')
    expect(twins(dressed)).toEqual([])
    const both = await bots.create({ name: 'Both', avatarColor: '#ffffff', avatarOutfit: 'party' })
    expect(both).toMatchObject({ avatarColor: '#ffffff', avatarOutfit: 'party' })
    expect(twins(both)).toEqual([])
  })

  it('saves an explicit avatar, null included, as given, and an unworn mascot plain', async () => {
    store.saveBot(...plain(PICKABLE_BOT_MASCOT_IDS.slice(1)))
    const free = await bots.create({ name: 'Free' })
    expect(free.avatar).toBe(mascotAvatar(PICKABLE_BOT_MASCOT_IDS[0]))
    expect(free.avatarColor ?? free.avatarOutfit).toBeUndefined()
    for (const [index, avatar] of ['mascot:B1', 'mascot:S2', null].entries()) {
      const made = await bots.create({ name: `Explicit ${index}`, avatar, suggestedMascot: 'C2' })
      expect(made.avatar).toBe(avatar)
      expect(made.avatarColor ?? made.avatarOutfit).toBeUndefined()
    }
    const look = { avatar: 'mascot:B1', avatarColor: '#123456', avatarOutfit: 'future-look' }
    expect(await bots.create({ name: 'Explicit look', ...look })).toMatchObject(look)
  })

  it('sends a card mascot as an explicit avatar to a host that takes no suggestion', () => {
    const old = proposalCreateParams(
      { name: 'Old host', purpose: 'Sample.', mascot: 'E2' },
      'claude',
      {
        templatePackages: false
      }
    )
    expect(old).toMatchObject({ avatar: 'mascot:E2' })
    expect(old).not.toHaveProperty('suggestedMascot')
    const next = proposalCreateParams(
      { name: 'New host', purpose: 'Sample.', mascot: 'E2' },
      'claude',
      {
        templatePackages: true,
        mascotSuggested: true
      }
    )
    expect(next).not.toHaveProperty('avatar')
    expect(BotRemoteOfferCreateParams.parse(next)).toMatchObject({ suggestedMascot: 'E2' })
  })
})
