// @vitest-environment happy-dom
import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { PICKABLE_BOT_MASCOT_IDS, mascotAvatar } from '../../../../shared/bot-avatar'
import { useNewBotPicture } from './use-new-bot-picture'

const shared = { color: '#f4c4cf', outfit: 'tie' as const }

describe('a new bot from a shared mascot', () => {
  it("is made on the sharer's tile color and outfit", () => {
    const { result } = renderHook(() =>
      useNewBotPicture({ colors: true, outfits: true }, 'H1', undefined, shared)
    )
    expect(result.current).toMatchObject({
      avatar: 'mascot:H1',
      avatarColor: '#f4c4cf',
      avatarOutfit: 'tie'
    })
  })

  it('leaves off what the host cannot store', () => {
    const { result } = renderHook(() =>
      useNewBotPicture({ colors: true, outfits: false }, 'H1', undefined, shared)
    )
    expect(result.current.avatarColor).toBe('#f4c4cf')
    expect(result.current.avatarOutfit).toBeUndefined()
  })

  it("keeps an outfit this version doesn't draw, for a newer Agent Loft", () => {
    const { result } = renderHook(() =>
      useNewBotPicture({ colors: true, outfits: true }, 'H1', undefined, { outfit: 'aviator' })
    )
    expect(result.current.outfit).toBeNull()
    expect(result.current.avatarOutfit).toBe('aviator')
  })
})

describe('unsaved-picture tracking', () => {
  it('marks any picture change dirty, until reset, so leaving confirms the discard', () => {
    const { result } = renderHook(() => useNewBotPicture({ colors: true, outfits: true }))
    expect(result.current.dirty).toBe(false)
    act(() => result.current.onUpload('cGln', -1))
    expect(result.current.dirty).toBe(true)
    act(() => result.current.reset())
    expect(result.current.dirty).toBe(false)
    act(() => result.current.onColorChange?.('#f4c4cf'))
    expect(result.current.dirty).toBe(true)
    act(() => result.current.reset())
    act(() => result.current.descriptionDraft.onChange('a fox in a scarf'))
    expect(result.current.dirty).toBe(true)
  })
})

describe("a new bot's opening picture", () => {
  it("is the one mascot the host's bots left, and stays where the owner moves it", () => {
    const [free, ...worn] = PICKABLE_BOT_MASCOT_IDS
    const taken = worn.map((id) => ({ avatar: mascotAvatar(id) }))
    const { result } = renderHook(() => useNewBotPicture({ colors: true, outfits: true, taken }))
    expect(result.current.avatar).toBe(mascotAvatar(free))
    act(() => result.current.onChange({ kind: 'mascot', index: 1 }))
    expect(result.current.avatar).toBe(mascotAvatar(PICKABLE_BOT_MASCOT_IDS[1]))
  })

  it("moves off a proposed mascot a bot of the host wears, but never off the bot's own", () => {
    const [free, ...worn] = PICKABLE_BOT_MASCOT_IDS
    const taken = worn.map((id) => ({ avatar: mascotAvatar(id) }))
    const host = { colors: true, outfits: true, taken }
    const opened = (own?: string, suggested?: string): string =>
      renderHook(() => useNewBotPicture(host, own, undefined, undefined, suggested)).result.current
        .avatar
    expect(opened(undefined, worn[3])).toBe(mascotAvatar(free))
    expect(opened(undefined, free)).toBe(mascotAvatar(free))
    expect(
      renderHook(() =>
        useNewBotPicture(
          { colors: true, outfits: true, taken: [] },
          undefined,
          undefined,
          undefined,
          worn[3]
        )
      ).result.current.avatar
    ).toBe(mascotAvatar(worn[3]))
    expect(opened(worn[3])).toBe(mascotAvatar(worn[3]))
  })
})
