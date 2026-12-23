// @vitest-environment happy-dom
// A group's item row draws the face the Bots list draws for the same stored avatar. Seeded bots only.
import { cleanup, render } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import type { Bot } from '../../../../../shared/bot-types'

// The tile paints a canvas; what it was asked to paint is the face.
vi.mock('../PixelMascotTile', () => ({
  BotPictureGeneratingVeil: () => null,
  PixelMascotTile: (look: { id: string; color?: string | null; outfit?: string | null }) => (
    <span data-face={`${look.id}|${look.color ?? ''}|${look.outfit ?? ''}`} />
  )
}))
vi.mock('@/lib/bot-catalog', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  readBotAvatarPng: () => new Promise<string | null>(() => {})
}))

import { BotAvatar } from '../BotAvatar'
import { BotItemRowFace } from './BotItemRowFace'
import { BotGroupFacePicturesContext, useBotGroupFacePictures } from './bot-group-face-pictures'

function seeded(avatar: string | null, look: Partial<Bot> = {}): Bot {
  return {
    id: 'seeded-bot',
    name: 'Quill',
    hostId: 'local',
    folder: 'seeded-bot',
    folderWorkspaceId: 'seeded-home',
    agent: 'claude',
    avatar,
    paused: false,
    notifications: { needsPermission: true, taskComplete: true, couldNotFinish: true },
    members: [],
    slack: null,
    linear: null,
    github: null,
    chatSessionId: null,
    createdAt: 1,
    updatedAt: 1,
    ...look
  }
}

/** The Items panel's wiring (BotGroupItemsPanel): the row inside the panel's face-picture store. */
function PanelRow({ bot }: { bot: Bot }): React.JSX.Element {
  const pictures = useBotGroupFacePictures()
  return (
    <BotGroupFacePicturesContext.Provider value={pictures}>
      <BotItemRowFace bot={bot} />
    </BotGroupFacePicturesContext.Provider>
  )
}

function faces(bot: Bot): { row: string; list: string } {
  const row = render(<PanelRow bot={bot} />)
  const list = render(<BotAvatar bot={bot} />)
  const read = (root: HTMLElement): string =>
    root.querySelector('[data-face]')?.getAttribute('data-face') ?? `text:${root.textContent ?? ''}`
  const shown = { row: read(row.container), list: read(list.container) }
  cleanup()
  return shown
}

afterEach(() => cleanup())

it.each([
  ['a known mascot with a tie', 'mascot:C2', 'tie', '#f4c4cf', 'C2|#f4c4cf|tie'],
  ['a known mascot as the artist', 'mascot:U1', 'artist', null, 'U1||artist'],
  ['a retired mascot as the reviewer', 'mascot:S2', 'reviewer', null, 'S2||reviewer'],
  ['an unknown mascot with a tie', 'mascot:Z9', 'tie', '#f4c4cf', 'D1|#f4c4cf|tie'],
  ['an unknown mascot as the artist', 'mascot:Q9', 'artist', null, 'B1||artist'],
  ['a plain mascot', 'mascot:D1', null, null, 'D1||'],
  ['an emoji', '🐙', 'tie', null, 'text:🐙'],
  ['an upload not read yet', 'upload:v1', 'tie', null, 'text:Q']
])(
  '%s draws the same face in a group item row and the Bots list',
  (_, avatar, outfit, color, face) => {
    const shown = faces(seeded(avatar, { avatarOutfit: outfit, avatarColor: color }))
    expect(shown.row).toBe(face)
    expect(shown.list).toBe(face)
  }
)
