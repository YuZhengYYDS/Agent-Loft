// @vitest-environment happy-dom
import { createRef, Profiler } from 'react'
import { act, cleanup, render, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TooltipProvider } from '@/components/ui/tooltip'
import type * as BotCatalog from '@/lib/bot-catalog'
import { publishBots, setBotHostListing } from '@/lib/bot-catalog-snapshot'
import { pixelPeople } from '@/lib/pixel-people/pixel-people'
import { mascotAvatar, uploadAvatar } from '../../../../shared/bot-avatar'
import { DEFAULT_BOT_AVATAR_COLOR } from '../../../../shared/bots/bot-avatar-color'
import type { Bot } from '../../../../shared/bot-types'
import type { BotGroupTurn as Turn } from '../../../../shared/bots/bot-group'
import type { ExecutionHostId } from '../../../../shared/execution-host/execution-host'
import { BotGroupTurn } from './BotGroupTurn'
import { BotGroupTranscriptRows } from './bot-group-transcript-rows'

const uploadMocks = vi.hoisted((): { pngByBot: Map<string, string | null>; reads: string[] } => ({
  pngByBot: new Map(),
  reads: []
}))

vi.mock('@/lib/bot-catalog', async (importOriginal) => {
  const actual = await importOriginal<typeof BotCatalog>()
  return {
    ...actual,
    readBotAvatarPng: async (bot: { hostId: string; id: string }) => {
      const key = `${bot.hostId}:${bot.id}`
      uploadMocks.reads.push(key)
      return uploadMocks.pngByBot.get(key) ?? null
    }
  }
})

let portraitCalls: { mascotId: string; outfit: string | null }[] = []

function makeBot(overrides: Partial<Bot> & { id: string }): Bot {
  return {
    name: 'Triage',
    hostId: 'local',
    folder: overrides.id,
    folderWorkspaceId: `ws-${overrides.id}`,
    agent: 'claude',
    avatar: mascotAvatar('F1'),
    avatarColor: '#c9b8e8',
    avatarOutfit: 'tie',
    paused: false,
    notifications: { needsPermission: false, taskComplete: false, couldNotFinish: false },
    members: [],
    slack: null,
    linear: null,
    github: null,
    chatSessionId: null,
    createdAt: 1,
    updatedAt: 1,
    ...overrides
  }
}

function makeTurn(overrides: Partial<Turn> = {}): Turn {
  return {
    operationId: 'op-1',
    botId: 'bot-1',
    botName: 'Triage Old Name',
    avatar: mascotAvatar('F1'),
    avatarColor: '#f4c4cf',
    avatarOutfit: 'party',
    agent: 'claude',
    sessionId: 'bot-group-member-1',
    reply: 'Past reply content.',
    outcome: 'success',
    durationMs: 2_000,
    ...overrides
  }
}

function renderTurn(turn: Turn, hostId: ExecutionHostId = 'local') {
  const roomLinks = { onLinkClick: undefined, request: () => {}, rootRef: createRef<HTMLElement>() }
  const roomRows = new BotGroupTranscriptRows()
  return render(
    <TooltipProvider>
      <BotGroupTurn
        hostId={hostId}
        turn={turn}
        files={null}
        roomLinks={roomLinks}
        roomRows={roomRows}
        tabId="room-tab"
        isVisible
        onStop={() => {}}
        onReply={() => {}}
        scrollMessageToTop={() => {}}
      />
    </TooltipProvider>
  )
}

function readAvatarDom(container: HTMLElement) {
  const identity = container.querySelector('[role="img"]')
  const tileNode = identity?.querySelector('span[aria-hidden]')
  const tile = tileNode instanceof HTMLElement ? tileNode : null
  const imgNode = identity?.querySelector('img')
  const img = imgNode instanceof HTMLImageElement ? imgNode : null
  return {
    ariaLabel: identity?.getAttribute('aria-label') ?? null,
    backgroundColor: tile?.style.backgroundColor ?? null,
    imgSrc: img?.getAttribute('src') ?? null
  }
}

beforeEach(() => {
  portraitCalls = []
  uploadMocks.pngByBot.clear()
  uploadMocks.reads = []
  vi.spyOn(pixelPeople, 'portraitUrl').mockImplementation((spec, kind, scale) => {
    portraitCalls.push({ mascotId: spec.mascotId, outfit: spec.outfit ?? null })
    return `mock-portrait://${spec.mascotId}/${spec.outfit ?? 'none'}/${kind}/${scale}`
  })
  setBotHostListing({ hosts: [{ hostId: 'local', state: 'live' }], updateNeeded: [] })
  publishBots([], undefined, 'local')
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  setBotHostListing({ hosts: [{ hostId: 'local', state: 'live' }], updateNeeded: [] })
  publishBots([], undefined, 'local')
})

describe('BotGroupTurn live avatar', () => {
  it('renders live mascot, color, and outfit when the bot exists in the catalog', () => {
    publishBots(
      [
        makeBot({
          id: 'bot-1',
          avatar: mascotAvatar('K2'),
          avatarColor: '#123456',
          avatarOutfit: 'hard-hat'
        })
      ],
      undefined,
      'local'
    )

    const { container } = renderTurn(makeTurn())
    const avatar = readAvatarDom(container)
    expect(avatar.imgSrc).toBe('mock-portrait://K2/hard-hat/icon/1')
    expect(avatar.backgroundColor).toBe('#123456')
  })

  it('uses live cleared color and outfit instead of leaking stored turn values', () => {
    publishBots(
      [
        makeBot({
          id: 'bot-1',
          avatar: mascotAvatar('B1'),
          avatarColor: undefined,
          avatarOutfit: undefined
        })
      ],
      undefined,
      'local'
    )

    const { container } = renderTurn(
      makeTurn({ avatar: mascotAvatar('F1'), avatarColor: '#f4c4cf', avatarOutfit: 'party' })
    )
    const avatar = readAvatarDom(container)
    expect(avatar.imgSrc).toBe('mock-portrait://B1/none/icon/1')
    expect(avatar.backgroundColor).toBe(DEFAULT_BOT_AVATAR_COLOR)
  })

  it('updates an already-mounted turn immediately without remount when the bot avatar changes', () => {
    publishBots(
      [
        makeBot({
          id: 'bot-1',
          avatar: mascotAvatar('A1'),
          avatarColor: '#112233',
          avatarOutfit: 'tie'
        })
      ],
      undefined,
      'local'
    )

    const { container } = renderTurn(makeTurn())
    const sectionBefore = container.querySelector('section[data-group-turn="op-1"]')
    expect(readAvatarDom(container).imgSrc).toBe('mock-portrait://A1/tie/icon/1')
    expect(readAvatarDom(container).backgroundColor).toBe('#112233')

    act(() => {
      publishBots(
        [
          makeBot({
            id: 'bot-1',
            avatar: mascotAvatar('E2'),
            avatarColor: '#445566',
            avatarOutfit: 'scientist'
          })
        ],
        undefined,
        'local'
      )
    })

    const sectionAfter = container.querySelector('section[data-group-turn="op-1"]')
    expect(sectionAfter).toBe(sectionBefore)
    expect(readAvatarDom(container).imgSrc).toBe('mock-portrait://E2/scientist/icon/1')
    expect(readAvatarDom(container).backgroundColor).toBe('#445566')
  })

  it('keeps displaying the stored turn botName even when the live bot is renamed', () => {
    publishBots(
      [
        makeBot({
          id: 'bot-1',
          name: 'Renamed Live Bot',
          avatar: mascotAvatar('D1'),
          avatarColor: '#224466',
          avatarOutfit: 'reviewer'
        })
      ],
      undefined,
      'local'
    )

    const { container } = renderTurn(makeTurn({ botName: 'Stored Turn Name' }))
    expect(container.textContent).toContain('Stored Turn Name')
    expect(container.textContent).not.toContain('Renamed Live Bot')
    expect(readAvatarDom(container).ariaLabel).toBe('Stored Turn Name')

    act(() => {
      publishBots(
        [
          makeBot({
            id: 'bot-1',
            name: 'Renamed Again',
            avatar: mascotAvatar('G1'),
            avatarColor: '#664422',
            avatarOutfit: 'artist'
          })
        ],
        undefined,
        'local'
      )
    })

    expect(container.textContent).toContain('Stored Turn Name')
    expect(container.textContent).not.toContain('Renamed Again')
    expect(readAvatarDom(container).imgSrc).toBe('mock-portrait://G1/artist/icon/1')
  })

  it('falls back to the stored turn snapshot when the bot is deleted or its host is unlisted', () => {
    const turn = makeTurn({
      avatar: mascotAvatar('F1'),
      avatarColor: '#f4c4cf',
      avatarOutfit: 'party'
    })

    // Absent on local host (deleted)
    const { container } = renderTurn(turn, 'local')
    expect(readAvatarDom(container).imgSrc).toBe('mock-portrait://F1/party/icon/1')
    expect(readAvatarDom(container).backgroundColor).toBe('#f4c4cf')

    // Appears live, then gets deleted -> returns to stored snapshot
    act(() => {
      publishBots(
        [
          makeBot({
            id: 'bot-1',
            avatar: mascotAvatar('M1'),
            avatarColor: '#00aa88',
            avatarOutfit: 'security'
          })
        ],
        undefined,
        'local'
      )
    })
    expect(readAvatarDom(container).imgSrc).toBe('mock-portrait://M1/security/icon/1')

    act(() => {
      publishBots([], undefined, 'local')
    })
    expect(readAvatarDom(container).imgSrc).toBe('mock-portrait://F1/party/icon/1')
    expect(readAvatarDom(container).backgroundColor).toBe('#f4c4cf')

    // Unlisted remote host
    cleanup()
    const unlisted = renderTurn(turn, 'runtime:unlisted-host')
    expect(readAvatarDom(unlisted.container).imgSrc).toBe('mock-portrait://F1/party/icon/1')
    expect(readAvatarDom(unlisted.container).backgroundColor).toBe('#f4c4cf')
  })

  it('never cross-matches the same botId on a different hostId', () => {
    setBotHostListing({
      hosts: [
        { hostId: 'local', state: 'live' },
        { hostId: 'runtime:peer-a', state: 'live' }
      ],
      updateNeeded: []
    })
    publishBots(
      [
        makeBot({
          id: 'bot-1',
          avatar: mascotAvatar('K2'),
          avatarColor: '#990000',
          avatarOutfit: 'detective'
        })
      ],
      undefined,
      'runtime:peer-a'
    )

    // Turn is on 'local' where bot-1 is absent: must NOT pick up runtime:peer-a's bot-1.
    const localView = renderTurn(
      makeTurn({ avatar: mascotAvatar('F1'), avatarColor: '#f4c4cf', avatarOutfit: 'party' }),
      'local'
    )
    expect(readAvatarDom(localView.container).imgSrc).toBe('mock-portrait://F1/party/icon/1')
    expect(readAvatarDom(localView.container).backgroundColor).toBe('#f4c4cf')

    // Turn on 'runtime:peer-a' DOES match runtime:peer-a's bot-1.
    const peerView = renderTurn(
      makeTurn({ avatar: mascotAvatar('F1'), avatarColor: '#f4c4cf', avatarOutfit: 'party' }),
      'runtime:peer-a'
    )
    expect(readAvatarDom(peerView.container).imgSrc).toBe('mock-portrait://K2/detective/icon/1')
    expect(readAvatarDom(peerView.container).backgroundColor).toBe('#990000')
  })

  it('falls back to stored snapshot on a non-empty host list missing the bot and switches to live when re-added', () => {
    const otherBot = makeBot({
      id: 'bot-other',
      name: 'Other',
      avatar: mascotAvatar('H1'),
      avatarColor: '#336699',
      avatarOutfit: 'reviewer'
    })
    publishBots([otherBot], undefined, 'local')

    const turn = makeTurn({
      operationId: 'op-non-empty-miss',
      botId: 'bot-1',
      avatar: mascotAvatar('F1'),
      avatarColor: '#f4c4cf',
      avatarOutfit: 'party'
    })
    const { container } = renderTurn(turn, 'local')
    const sectionBefore = container.querySelector('section[data-group-turn="op-non-empty-miss"]')
    expect(readAvatarDom(container).imgSrc).toBe('mock-portrait://F1/party/icon/1')
    expect(readAvatarDom(container).backgroundColor).toBe('#f4c4cf')

    // Re-add bot-1 alongside bot-other: mounted turn switches to live avatar without remounting.
    act(() => {
      publishBots(
        [
          otherBot,
          makeBot({
            id: 'bot-1',
            avatar: mascotAvatar('E2'),
            avatarColor: '#146c54',
            avatarOutfit: 'scientist'
          })
        ],
        undefined,
        'local'
      )
    })
    const sectionAfter = container.querySelector('section[data-group-turn="op-non-empty-miss"]')
    expect(sectionAfter).toBe(sectionBefore)
    expect(readAvatarDom(container).imgSrc).toBe('mock-portrait://E2/scientist/icon/1')
    expect(readAvatarDom(container).backgroundColor).toBe('#146c54')

    // Remove bot-1 again while keeping bot-other: falls back to stored turn snapshot.
    act(() => {
      publishBots([otherBot], undefined, 'local')
    })
    expect(container.querySelector('section[data-group-turn="op-non-empty-miss"]')).toBe(
      sectionBefore
    )
    expect(readAvatarDom(container).imgSrc).toBe('mock-portrait://F1/party/icon/1')
    expect(readAvatarDom(container).backgroundColor).toBe('#f4c4cf')
  })

  it('never cross-matches when the local host list is non-empty without bot-1 while another host lists bot-1', () => {
    setBotHostListing({
      hosts: [
        { hostId: 'local', state: 'live' },
        { hostId: 'runtime:peer-a', state: 'live' }
      ],
      updateNeeded: []
    })
    publishBots(
      [
        makeBot({
          id: 'bot-other',
          name: 'Other',
          avatar: mascotAvatar('H1'),
          avatarColor: '#336699',
          avatarOutfit: 'reviewer'
        })
      ],
      undefined,
      'local'
    )
    publishBots(
      [
        makeBot({
          id: 'bot-1',
          avatar: mascotAvatar('K2'),
          avatarColor: '#990000',
          avatarOutfit: 'detective'
        })
      ],
      undefined,
      'runtime:peer-a'
    )

    const localView = renderTurn(
      makeTurn({ avatar: mascotAvatar('F1'), avatarColor: '#f4c4cf', avatarOutfit: 'party' }),
      'local'
    )
    expect(readAvatarDom(localView.container).imgSrc).toBe('mock-portrait://F1/party/icon/1')
    expect(readAvatarDom(localView.container).backgroundColor).toBe('#f4c4cf')
  })

  it('uses the live uploaded-image version and updates immediately when the upload changes', async () => {
    uploadMocks.pngByBot.set('local:bot-upload', 'VjI=')
    publishBots(
      [
        makeBot({
          id: 'bot-upload',
          avatar: uploadAvatar('v2'),
          avatarColor: undefined,
          avatarOutfit: undefined
        })
      ],
      undefined,
      'local'
    )

    const { container } = renderTurn(
      makeTurn({
        operationId: 'op-upload',
        botId: 'bot-upload',
        avatar: uploadAvatar('v1'),
        avatarColor: undefined,
        avatarOutfit: undefined
      })
    )

    await waitFor(() => {
      expect(readAvatarDom(container).imgSrc).toBe('data:image/png;base64,VjI=')
    })

    uploadMocks.pngByBot.set('local:bot-upload', 'VjM=')
    act(() => {
      publishBots(
        [
          makeBot({
            id: 'bot-upload',
            avatar: uploadAvatar('v3'),
            avatarColor: undefined,
            avatarOutfit: undefined
          })
        ],
        undefined,
        'local'
      )
    })

    await waitFor(() => {
      expect(readAvatarDom(container).imgSrc).toBe('data:image/png;base64,VjM=')
    })
  })

  it('causes zero re-renders on unrelated turns across 200 mounted turns', () => {
    const botTarget = makeBot({
      id: 'bot-target',
      name: 'Target',
      avatar: mascotAvatar('A1'),
      avatarColor: '#112233',
      avatarOutfit: 'tie'
    })
    const botOtherA = makeBot({
      id: 'bot-other-a',
      name: 'Other A',
      avatar: mascotAvatar('B1'),
      avatarColor: '#223344',
      avatarOutfit: 'party'
    })
    const botOtherB = makeBot({
      id: 'bot-other-b',
      name: 'Other B',
      avatar: mascotAvatar('D1'),
      avatarColor: '#334455',
      avatarOutfit: 'artist'
    })
    publishBots([botTarget, botOtherA, botOtherB], undefined, 'local')

    // 200 turns: 10 for bot-target, 10 for bot-other-a, 180 for bot-other-b.
    const turns: Turn[] = Array.from({ length: 200 }, (_, index) => {
      const botId = index < 10 ? 'bot-target' : index < 20 ? 'bot-other-a' : 'bot-other-b'
      return makeTurn({
        operationId: `op-${index}`,
        botId,
        botName: `Stored ${botId}`,
        sessionId: `session-${botId}`
      })
    })
    const roomLinks = {
      onLinkClick: undefined,
      request: () => {},
      rootRef: createRef<HTMLElement>()
    }
    const roomRows = new BotGroupTranscriptRows()
    const noop = () => {}

    const renderCounts = new Map<string, number>()
    const onRender = (id: string) => {
      renderCounts.set(id, (renderCounts.get(id) ?? 0) + 1)
    }

    render(
      <TooltipProvider>
        {turns.map((turn) => (
          <Profiler key={turn.operationId} id={turn.operationId} onRender={onRender}>
            <BotGroupTurn
              hostId="local"
              turn={turn}
              files={null}
              roomLinks={roomLinks}
              roomRows={roomRows}
              tabId="room-tab"
              isVisible
              onStop={noop}
              onReply={noop}
              scrollMessageToTop={noop}
            />
          </Profiler>
        ))}
      </TooltipProvider>
    )

    const resetCounts = () => {
      renderCounts.clear()
      portraitCalls = []
    }
    const countForRange = (start: number, end: number) => {
      let total = 0
      for (let i = start; i < end; i++) {
        total += renderCounts.get(`op-${i}`) ?? 0
      }
      return total
    }

    // 1. Unrelated bot status change (bot-other-a paused): 0 re-renders across all 200 turns.
    resetCounts()
    const botOtherAPaused = { ...botOtherA, paused: true, updatedAt: 2 }
    act(() => {
      publishBots([botTarget, botOtherAPaused, botOtherB], undefined, 'local')
    })
    expect(countForRange(0, 200)).toBe(0)
    expect(portraitCalls).toHaveLength(0)

    // 2. Unrelated bot avatar change (bot-other-a): only its 10 turns re-render; 0 on other 190.
    resetCounts()
    const botOtherANewAvatar = { ...botOtherAPaused, avatar: mascotAvatar('E1'), updatedAt: 3 }
    act(() => {
      publishBots([botTarget, botOtherANewAvatar, botOtherB], undefined, 'local')
    })
    expect(countForRange(0, 10)).toBe(0)
    expect(countForRange(10, 20)).toBe(10)
    expect(countForRange(20, 200)).toBe(0)
    expect(portraitCalls).toHaveLength(10)

    // 3. Target bot non-avatar field changes (name + paused): 0 re-renders across all 200 turns.
    resetCounts()
    const botTargetRenamed = { ...botTarget, name: 'Target v2', paused: true, updatedAt: 4 }
    act(() => {
      publishBots([botTargetRenamed, botOtherANewAvatar, botOtherB], undefined, 'local')
    })
    expect(countForRange(0, 200)).toBe(0)
    expect(portraitCalls).toHaveLength(0)

    // 4. Target bot avatar change: only its 10 turns re-render; 0 on the 190 unrelated turns.
    resetCounts()
    const botTargetNewAvatar = {
      ...botTargetRenamed,
      avatar: mascotAvatar('K2'),
      avatarColor: '#abcdef',
      avatarOutfit: 'scientist',
      updatedAt: 5
    }
    act(() => {
      publishBots([botTargetNewAvatar, botOtherANewAvatar, botOtherB], undefined, 'local')
    })
    expect(countForRange(0, 10)).toBe(10)
    expect(countForRange(10, 200)).toBe(0)
    expect(portraitCalls).toHaveLength(10)
  })
})
