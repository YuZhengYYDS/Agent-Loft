// @vitest-environment happy-dom
import { useState } from 'react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TooltipProvider } from '@/components/ui/tooltip'
import { PICKABLE_BOT_MASCOT_IDS } from '../../../../shared/bot-avatar'
import { BOT_AVATAR_OUTFITS } from '../../../../shared/bots/bot-avatar-outfit'
import { BotPicturePicker, type BotPictureValue } from './BotPicturePicker'
import { readAvatarCapability, refreshAvatarCapability } from './avatar-generation-capability-store'

afterEach(() => {
  cleanup()
  Reflect.deleteProperty(window, 'api')
})

describe('BotPicturePicker on a retired mascot', () => {
  it('keeps the bot on S2 with retired badge, excludes S2 from pickable grid, lets it wear all 9 outfits, and drops S2 once switched away', async () => {
    // A ready agent: Generate never takes the retired mascot's tile.
    Reflect.set(window, 'api', {
      avatarGeneration: {
        capability: async () => ({ agents: [{ agent: 'codex', status: 'ready' }] })
      }
    })
    refreshAvatarCapability()
    await waitFor(() => expect(readAvatarCapability()).toHaveLength(1))
    const onChangeSpy = vi.fn()
    const onOutfitChange = vi.fn()

    function StatefulRetiredPicker(): React.JSX.Element {
      const [value, setValue] = useState<BotPictureValue>({ kind: 'custom' })
      return (
        <TooltipProvider>
          <BotPicturePicker
            value={value}
            custom={{
              src: 'data:image/svg+xml,S2',
              fallback: '',
              after: 4,
              description: 'Current picture',
              mascot: 'S2'
            }}
            onChange={(next) => {
              onChangeSpy(next)
              setValue(next)
            }}
            onUpload={() => {}}
            color="#f4c4cf"
            onColorChange={() => {}}
            outfit={null}
            onOutfitChange={onOutfitChange}
          />
        </TooltipProvider>
      )
    }

    render(<StatefulRetiredPicker />)

    // Current hero preview shows S2 (custom) with retired indicator
    expect(document.querySelector('[data-position="current"]')?.getAttribute('data-face')).toBe(
      'custom'
    )
    expect(document.querySelector('[data-bot-picture-retired]')).toBeTruthy()

    // Selectable character grid matches PICKABLE_BOT_MASCOT_IDS and excludes S2
    const gridButtons = [...document.querySelectorAll<HTMLButtonElement>('[data-grid-face]')]
    expect(gridButtons).toHaveLength(PICKABLE_BOT_MASCOT_IDS.length)
    expect(gridButtons.some((b) => b.dataset.gridFace === 'S2')).toBe(false)
    expect(gridButtons.some((b) => b.dataset.gridFace === 'custom')).toBe(false)

    // All 9 outfits + No outfit are previewed and selectable on S2
    fireEvent.click(screen.getByRole('button', { name: 'Outfit' }))
    const outfitGroup = await screen.findByRole('group', { name: 'Outfit' })
    expect(outfitGroup.querySelectorAll('button')).toHaveLength(BOT_AVATAR_OUTFITS.length + 1)
    fireEvent.click(await screen.findByRole('button', { name: 'Tie' }))
    expect(onOutfitChange).toHaveBeenCalledWith('tie')
    expect(onChangeSpy).not.toHaveBeenCalled()

    // Switching to a pickable character removes S2 completely so it can no longer be re-selected
    fireEvent.click(gridButtons[0])
    expect(onChangeSpy).toHaveBeenCalledWith({ kind: 'mascot', index: 0 })
    expect(document.querySelector('[data-bot-picture-retired]')).toBeNull()
    expect(document.querySelector('[data-position="current"]')?.getAttribute('data-face')).toBe(
      PICKABLE_BOT_MASCOT_IDS[0]
    )
    // Stepping backwards wraps to last pickable mascot, never back to S2
    fireEvent.click(screen.getByRole('button', { name: 'Previous picture' }))
    expect(document.querySelector('[data-position="current"]')?.getAttribute('data-face')).toBe(
      PICKABLE_BOT_MASCOT_IDS.at(-1)
    )
  })
})

describe('BotPicturePicker with no image agent found', () => {
  it('still offers Generate, and Esc puts the colors back', async () => {
    Reflect.set(window, 'api', { avatarGeneration: { capability: async () => ({ agents: [] }) } })
    render(
      <TooltipProvider>
        <BotPicturePicker
          value={{ kind: 'mascot', index: 0 }}
          custom={null}
          onChange={() => {}}
          onUpload={() => {}}
          color={null}
          onColorChange={() => {}}
        />
      </TooltipProvider>
    )
    const generate = screen.getByRole('button', { name: 'Generate', pressed: false })
    fireEvent.click(generate)
    const field = screen.getByRole('textbox', { name: 'Picture description' })
    fireEvent.change(field, { target: { value: 'a fox' } })

    await waitFor(() => expect(readAvatarCapability()).toEqual([]))
    expect(screen.getByText('Needs Codex or Grok signed in.')).toBeTruthy()
    const send = screen.getAllByRole('button', { name: 'Generate' }).find((b) => b !== generate)
    expect(send?.hasAttribute('disabled')).toBe(true)
    fireEvent.keyDown(field, { key: 'Escape' })
    expect(generate.getAttribute('aria-pressed')).toBe('false')
  })
})
