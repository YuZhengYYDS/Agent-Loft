// @vitest-environment happy-dom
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
})
