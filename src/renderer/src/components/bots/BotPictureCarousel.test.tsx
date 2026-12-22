// @vitest-environment happy-dom
import { useState } from 'react'
import { cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TooltipProvider } from '@/components/ui/tooltip'
import { BotPictureCarousel, type BotPictureFace } from './BotPictureCarousel'

const KEYS = ['a', 'b', 'c', 'd', 'e', 'f']
const FACES: BotPictureFace[] = KEYS.map((key) => ({
  key,
  src: `data:image/png;base64,${key}`,
  fallback: ''
}))

function carousel(
  index: number,
  handlers: { onPick?: () => void; onIndexChange?: (index: number) => void } = {}
): React.JSX.Element {
  return (
    <TooltipProvider>
      <BotPictureCarousel
        faces={FACES}
        index={index}
        dropping={false}
        description=""
        onIndexChange={handlers.onIndexChange ?? (() => {})}
        onPick={handlers.onPick}
      />
    </TooltipProvider>
  )
}

function ControlledCarousel({
  initialIndex,
  onPick,
  onIndexChange
}: {
  initialIndex: number
  onPick?: () => void
  onIndexChange?: (index: number) => void
}): React.JSX.Element {
  const [index, setIndex] = useState(initialIndex)
  return (
    <TooltipProvider>
      <BotPictureCarousel
        faces={FACES}
        index={index}
        dropping={false}
        description=""
        onIndexChange={(next) => {
          setIndex(next)
          onIndexChange?.(next)
        }}
        onPick={onPick}
      />
    </TooltipProvider>
  )
}

beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('BotPictureCarousel pick', () => {
  it('picks on a click or Enter on the current face, and only browses from a neighbour', () => {
    const onPick = vi.fn()
    const onIndexChange = vi.fn()
    render(carousel(1, { onPick, onIndexChange }))
    fireEvent.click(document.querySelector('[data-face="c"]')!)
    expect(onPick).not.toHaveBeenCalled()
    expect(onIndexChange).toHaveBeenCalledWith(2)

    fireEvent.click(document.querySelector('[data-face="b"]')!)
    fireEvent.keyDown(document.querySelector('[aria-roledescription="carousel"]')!, {
      key: 'Enter'
    })
    expect(onPick).toHaveBeenCalledTimes(2)
  })

  it('syncs DOM focus to the newly selected grid tile on ArrowRight so Enter never reverts to the previous tile', () => {
    const onPick = vi.fn()
    const onIndexChange = vi.fn()
    render(<ControlledCarousel initialIndex={1} onPick={onPick} onIndexChange={onIndexChange} />)

    const tileA = document.querySelector<HTMLButtonElement>('[data-grid-face="a"]')!
    tileA.focus()
    fireEvent.click(tileA)
    expect(document.querySelector('[data-position="current"]')?.getAttribute('data-face')).toBe('a')
    expect(document.activeElement).toBe(tileA)

    fireEvent.keyDown(tileA, { key: 'ArrowRight' })
    expect(document.querySelector('[data-position="current"]')?.getAttribute('data-face')).toBe('b')
    const tileB = document.querySelector<HTMLButtonElement>('[data-grid-face="b"]')!
    expect(document.activeElement).toBe(tileB)

    // Pressing Enter activates the focused B tile (calling onPick), never reverting back to A
    onIndexChange.mockClear()
    if (document.activeElement instanceof HTMLElement) {
      fireEvent.click(document.activeElement)
    }
    expect(document.querySelector('[data-position="current"]')?.getAttribute('data-face')).toBe('b')
    expect(onIndexChange).not.toHaveBeenCalled()
    expect(onPick).toHaveBeenCalledTimes(1)
  })

  it('does not steal focus from the Next arrow button when stepping via the button', () => {
    render(<ControlledCarousel initialIndex={0} />)
    const nextBtn = document.querySelector<HTMLButtonElement>('button[aria-label="Next picture"]')!
    nextBtn.focus()
    fireEvent.click(nextBtn)
    expect(document.querySelector('[data-position="current"]')?.getAttribute('data-face')).toBe('b')
    expect(document.activeElement).toBe(nextBtn)
  })
})
