// @vitest-environment happy-dom
import { act, cleanup, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { pixelPeople } from '@/lib/pixel-people/pixel-people'
import { PixelMascotTile } from './PixelMascotTile'

type FakeQuery = { media: string; listeners: Set<() => void> }

let queries: FakeQuery[] = []
let mediaListenersAdded = 0
let mediaListenersRemoved = 0

function setRatio(value: number): void {
  Object.defineProperty(window, 'devicePixelRatio', { configurable: true, value })
}

/** Only the resolution media query reports a scale change: no resize. */
function fireResolutionChange(): void {
  act(() => {
    for (const query of Array.from(queries)) {
      for (const listener of Array.from(query.listeners)) {
        listener()
      }
    }
  })
}

function activeMediaListeners(): number {
  return queries.reduce((sum, query) => sum + query.listeners.size, 0)
}

beforeEach(() => {
  queries = []
  mediaListenersAdded = 0
  mediaListenersRemoved = 0
  vi.stubGlobal('matchMedia', (media: string) => {
    const query: FakeQuery = { media, listeners: new Set() }
    queries.push(query)
    return {
      media,
      matches: true,
      addEventListener: (_type: string, listener: () => void) => {
        mediaListenersAdded++
        query.listeners.add(listener)
      },
      removeEventListener: (_type: string, listener: () => void) => {
        mediaListenersRemoved++
        query.listeners.delete(listener)
      }
    }
  })
  // happy-dom lays nothing out: a tile is as wide as its inline width.
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (
    this: HTMLElement
  ) {
    return Number.parseFloat(this.style.width) || 0
  })
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (
    this: HTMLElement
  ) {
    return Number.parseFloat(this.style.height) || 0
  })
  vi.spyOn(pixelPeople, 'portraitUrl').mockImplementation(
    (spec, kind, scale) => `${spec.mascotId}:${kind}@${scale}`
  )
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  Reflect.deleteProperty(window, 'api')
  setRatio(1)
})

function tile(side: number, color: string | null = null): React.JSX.Element {
  return (
    <PixelMascotTile
      id="A1"
      color={color}
      size={side > 48 ? 'large' : 'small'}
      style={{ width: `${side}px`, height: `${side}px` }}
    />
  )
}

function drawn(img: HTMLImageElement | null): string {
  if (!img) {
    throw new Error('no image')
  }
  const { left, top, width, height } = img.style
  return `${img.getAttribute('src')} ${left} ${top} ${width} ${height}`
}

describe('PixelMascotTile at a changing display scale', () => {
  it('redraws on the resolution media query alone', () => {
    setRatio(2)
    const view = render(
      <>
        {tile(24)}
        {tile(32)}
      </>
    )
    const images = (): string[] => [...view.container.querySelectorAll('img')].map(drawn)
    expect(images()).toEqual(['A1:portrait@1 4px 4px 16px 16px', 'A1:portrait@2 0px 0px 32px 32px'])

    setRatio(1)
    fireResolutionChange()
    expect(images()).toEqual(['A1:icon@1 4px 4px 16px 16px', 'A1:portrait@1 0px 0px 32px 32px'])

    setRatio(2)
    fireResolutionChange()
    expect(images()).toEqual(['A1:portrait@1 4px 4px 16px 16px', 'A1:portrait@2 0px 0px 32px 32px'])
  })

  it('takes the live scale when it renders again, with no notification at all', () => {
    setRatio(2)
    const view = render(tile(24, '#112233'))
    expect(drawn(view.container.querySelector('img'))).toBe('A1:portrait@1 4px 4px 16px 16px')

    setRatio(1)
    view.rerender(tile(24, '#445566'))
    expect(drawn(view.container.querySelector('img'))).toBe('A1:icon@1 4px 4px 16px 16px')
  })

  it('a signal at the watched scale corrects a tile that rendered at another scale in between', () => {
    setRatio(2)
    const view = render(tile(24, '#112233'))
    setRatio(1)
    view.rerender(tile(24, '#445566'))
    expect(drawn(view.container.querySelector('img'))).toBe('A1:icon@1 4px 4px 16px 16px')

    setRatio(2)
    act(() => {
      window.dispatchEvent(new Event('resize'))
    })
    expect(drawn(view.container.querySelector('img'))).toBe('A1:portrait@1 4px 4px 16px 16px')
  })

  it('a signal at the watched scale corrects a tile first mounted at another scale', () => {
    setRatio(2)
    render(<div>{tile(32)}</div>)
    setRatio(1)
    const late = render(tile(24))
    expect(drawn(late.container.querySelector('img'))).toBe('A1:icon@1 4px 4px 16px 16px')

    setRatio(2)
    act(() => {
      window.dispatchEvent(new Event('resize'))
    })
    expect(drawn(late.container.querySelector('img'))).toBe('A1:portrait@1 4px 4px 16px 16px')
  })

  it('redraws when the document becomes visible after a silent scale change', () => {
    setRatio(2)
    const view = render(tile(24))
    setRatio(1)
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(drawn(view.container.querySelector('img'))).toBe('A1:icon@1 4px 4px 16px 16px')
  })

  it('redraws when the window is shown again and lets go of that listener after the last tile', () => {
    let shownChanged: ((shown: boolean) => void) | null = null
    const unsubscribe = vi.fn()
    Reflect.set(window, 'api', {
      ui: {
        onWindowShownChanged: (listener: (shown: boolean) => void) => {
          shownChanged = listener
          return unsubscribe
        }
      }
    })
    setRatio(2)
    const view = render(
      <>
        {tile(24)}
        {tile(24)}
      </>
    )
    setRatio(1)
    act(() => {
      shownChanged?.(true)
    })
    expect([...view.container.querySelectorAll('img')].map(drawn)).toEqual([
      'A1:icon@1 4px 4px 16px 16px',
      'A1:icon@1 4px 4px 16px 16px'
    ])

    view.unmount()
    expect(unsubscribe).toHaveBeenCalledTimes(1)
  })

  it('shares one watcher among 200 tiles and leaves no listener after the last', () => {
    const addWindow = vi.spyOn(window, 'addEventListener')
    const removeWindow = vi.spyOn(window, 'removeEventListener')
    const addDocument = vi.spyOn(document, 'addEventListener')
    const removeDocument = vi.spyOn(document, 'removeEventListener')
    const count = (spy: typeof addWindow, type: string): number =>
      spy.mock.calls.filter(([name]) => name === type).length

    const view = render(<>{Array.from({ length: 200 }, (_, index) => tile(24 + (index % 3)))}</>)
    expect(view.container.querySelectorAll('img')).toHaveLength(200)
    expect(mediaListenersAdded).toBe(1)
    expect(activeMediaListeners()).toBe(1)
    expect(count(addWindow, 'resize')).toBe(1)
    expect(count(addDocument, 'visibilitychange')).toBe(1)

    const draws = vi.mocked(pixelPeople.portraitUrl)
    draws.mockClear()
    fireResolutionChange()
    act(() => {
      window.dispatchEvent(new Event('resize'))
    })
    expect(draws).not.toHaveBeenCalled()
    setRatio(2)
    fireResolutionChange()
    expect(draws).toHaveBeenCalledTimes(200)

    view.unmount()
    expect(activeMediaListeners()).toBe(0)
    expect(mediaListenersRemoved).toBe(mediaListenersAdded)
    expect(count(removeWindow, 'resize')).toBe(1)
    expect(count(removeDocument, 'visibilitychange')).toBe(1)
  })

  // What the tiles drew before they followed the scale; the final screenshots rest on it.
  it.each([
    [16, 1, 'icon@1 0px 0px 16px 16px'],
    [20, 1, 'icon@1 2px 2px 16px 16px'],
    [24, 1, 'icon@1 4px 4px 16px 16px'],
    [28, 1, 'icon@1 6px 6px 16px 16px'],
    [32, 1, 'portrait@1 0px 0px 32px 32px'],
    [40, 1, 'portrait@1 4px 4px 32px 32px'],
    [48, 1, 'portrait@1 8px 8px 32px 32px'],
    [64, 1, 'portrait@2 0px 0px 64px 64px'],
    [128, 1, 'portrait@4 0px 0px 128px 128px'],
    [16, 2, 'portrait@1 0px 0px 16px 16px'],
    [20, 2, 'portrait@1 2px 2px 16px 16px'],
    [24, 2, 'portrait@1 4px 4px 16px 16px'],
    [28, 2, 'portrait@1 6px 6px 16px 16px'],
    [32, 2, 'portrait@2 0px 0px 32px 32px'],
    [40, 2, 'portrait@2 4px 4px 32px 32px'],
    [48, 2, 'portrait@3 0px 0px 48px 48px'],
    [64, 2, 'portrait@4 0px 0px 64px 64px'],
    [128, 2, 'portrait@8 0px 0px 128px 128px']
  ])('draws a %i px tile at scale %i as before', (side, ratio, expected) => {
    setRatio(ratio)
    const view = render(tile(side))
    expect(drawn(view.container.querySelector('img'))).toBe(`A1:${expected}`)
  })
})
