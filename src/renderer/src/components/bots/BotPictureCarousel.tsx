// Pixel avatar preview + direct-click character grid: exact integer pixel scaling throughout, zero CSS scale().
import React, { useEffect, useRef } from 'react'
import { Check, ChevronLeft, ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { BotAvatarTile } from './BotAvatar'
import type { BotMascotLook } from './bot-pixel-mascot'
import { PixelMascotTile } from './PixelMascotTile'
import { BotPictureVeil } from './BotPictureIntakeLine'

/** A picture, or a face that draws itself (Generate): shown large in the hero preview and selectable from the grid. */
export type BotPictureFace =
  | {
      key: string
      src: string | null
      fallback: string
      /** A mascot, drawn as its pixel character instead of `src`. */
      mascot?: BotMascotLook
      /** Shown in the hero preview while active, omitted from the selectable grid (e.g. retired S2). */
      retiredOnly?: boolean
      label?: string
      render?: undefined
    }
  | {
      key: string
      render: (current: boolean) => React.ReactNode
      label: string
      retiredOnly?: undefined
    }

function ArrowButton({
  label,
  side,
  onClick
}: {
  label: string
  side: 'left' | 'right'
  onClick: () => void
}): React.JSX.Element {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button type="button" variant="ghost" size="icon-sm" aria-label={label} onClick={onClick}>
          {side === 'left' ? <ChevronLeft /> : <ChevronRight />}
        </Button>
      </TooltipTrigger>
      <TooltipContent side="top" sideOffset={4}>
        {label}
      </TooltipContent>
    </Tooltip>
  )
}

function findOuterVerticalScroller(start: HTMLElement | null): HTMLElement | null {
  let node = start?.parentElement ?? null
  while (node) {
    if (node.scrollHeight > node.clientHeight) {
      const overflowY = getComputedStyle(node).overflowY
      if (overflowY === 'auto' || overflowY === 'scroll') {
        return node
      }
    }
    node = node.parentElement
  }
  return null
}

/** Focused integer-scaled hero preview with ←/→ stepping and a scrollable multi-column character grid below. */
export function BotPictureCarousel({
  faces,
  index,
  description,
  dropping,
  badge,
  retiredLabel,
  hideGrid = false,
  onIndexChange,
  onPick
}: {
  faces: readonly BotPictureFace[]
  index: number
  /** A picture is dragged in: the current face shows the drop target. */
  dropping: boolean
  /** Announced when the picture changes, e.g. "Mascot 3 of 31". */
  description: string
  /** Pinned to the current face's bottom-right corner (outfit toggle). */
  badge?: React.ReactNode
  /** Shown under the hero preview when the active face is a retired avatar (e.g. S2). */
  retiredLabel?: string | null
  /** Hides the grid while the Generate description field takes the vertical space. */
  hideGrid?: boolean
  onIndexChange: (index: number) => void
  /** The current picture is chosen; not offered for a face that draws itself. */
  onPick?: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const gridRef = useRef<HTMLDivElement>(null)
  const gridButtonRefs = useRef<Map<string, HTMLButtonElement>>(new Map())
  const pendingGridFocusKeyRef = useRef<string | null>(null)
  const count = faces.length
  const safeIndex = count > 0 ? Math.min(Math.max(0, index), count - 1) : 0
  const currentFace = faces[safeIndex]

  useEffect(() => {
    const targetKey = pendingGridFocusKeyRef.current
    if (!targetKey) {
      return
    }
    pendingGridFocusKeyRef.current = null
    const targetButton =
      gridButtonRefs.current.get(targetKey) ??
      (currentFace ? gridButtonRefs.current.get(currentFace.key) : undefined)
    if (targetButton) {
      targetButton.focus()
      if (typeof targetButton.scrollIntoView === 'function') {
        targetButton.scrollIntoView({ block: 'nearest' })
      }
    }
  }, [currentFace, safeIndex])

  const go = (next: number, syncGridFocus = false): void => {
    if (count <= 0) {
      return
    }
    const target = ((next % count) + count) % count
    if (target === safeIndex) {
      return
    }
    if (syncGridFocus) {
      const targetFace = faces[target]
      pendingGridFocusKeyRef.current = targetFace?.key ?? null
    }
    onIndexChange(target)
  }

  const pick = onPick && !currentFace?.render ? onPick : undefined
  type SelectablePictureFace = Extract<BotPictureFace, { render?: undefined }>
  const gridEntries = faces
    .map((face, faceIndex) => ({ face, faceIndex }))
    .filter(
      (entry): entry is { face: SelectablePictureFace; faceIndex: number } =>
        !entry.face.retiredOnly && !entry.face.render
    )

  return (
    <div
      role="group"
      aria-roledescription="carousel"
      aria-label={t('bots.new.picture', 'Picture')}
      tabIndex={0}
      className="group flex flex-col gap-2.5 outline-none"
      onKeyDown={(event) => {
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
          event.preventDefault()
          const focusInGrid =
            gridRef.current !== null &&
            document.activeElement instanceof Node &&
            gridRef.current.contains(document.activeElement)
          go(safeIndex + (event.key === 'ArrowLeft' ? -1 : 1), focusInGrid)
        } else if (
          pick &&
          (event.key === 'Enter' || event.key === ' ') &&
          event.target === event.currentTarget
        ) {
          event.preventDefault()
          pick()
        }
      }}
    >
      <div className="grid grid-cols-[2rem_minmax(0,1fr)_2rem] items-center gap-1">
        <ArrowButton
          label={t('bots.new.previousPicture', 'Previous picture')}
          side="left"
          onClick={() => go(safeIndex - 1)}
        />
        <div className="flex flex-col items-center gap-1.5">
          <div className="relative">
            {currentFace?.render ? (
              <div
                data-face={currentFace.key}
                data-position="current"
                className="relative size-24 rounded-xl outline-none group-focus-visible:ring-[3px] group-focus-visible:ring-ring/50"
              >
                {currentFace.render(true)}
              </div>
            ) : currentFace ? (
              <button
                type="button"
                tabIndex={-1}
                aria-hidden
                data-face={currentFace.key}
                data-position="current"
                data-dropping={dropping || undefined}
                data-pickable={pick !== undefined || undefined}
                onClick={() => pick?.()}
                className={cn(
                  'group/face relative block size-24 rounded-xl outline-none group-focus-visible:ring-[3px] group-focus-visible:ring-ring/50',
                  pick ? 'cursor-pointer' : 'cursor-default'
                )}
              >
                {currentFace.mascot ? (
                  <PixelMascotTile
                    id={currentFace.mascot.id}
                    color={currentFace.mascot.color}
                    outfit={currentFace.mascot.outfit}
                    size="large"
                    className="size-24 rounded-xl"
                  />
                ) : (
                  <BotAvatarTile
                    src={currentFace.src}
                    fallback={currentFace.fallback}
                    className="size-24 rounded-xl text-3xl"
                  />
                )}
                {dropping ? <BotPictureVeil /> : null}
                {pick && !dropping ? (
                  <span className="pointer-events-none absolute inset-0 hidden items-end justify-center rounded-xl bg-black/[0.04] pb-1.5 group-hover/face:flex">
                    <span className="flex items-center gap-1 rounded-full bg-black/60 px-2 py-0.5 text-xs font-medium text-white">
                      <Check className="size-3.5" />
                      {t('bots.new.usePicture', 'Use')}
                    </span>
                  </span>
                ) : null}
              </button>
            ) : null}
            {badge ? <div className="absolute -right-1.5 -bottom-1.5 z-30">{badge}</div> : null}
          </div>
          {retiredLabel ? (
            <span
              data-bot-picture-retired=""
              className="inline-flex items-center rounded-full border border-border bg-muted px-2 py-0.5 text-2xs font-medium text-muted-foreground"
            >
              {retiredLabel}
            </span>
          ) : null}
        </div>
        <ArrowButton
          label={t('bots.new.nextPicture', 'Next picture')}
          side="right"
          onClick={() => go(safeIndex + 1)}
        />
      </div>

      {!hideGrid && gridEntries.length > 1 ? (
        <div
          ref={gridRef}
          role="group"
          aria-label={t('bots.new.characterGrid', 'Choose character')}
          data-bot-picture-grid=""
          onWheel={(event) => {
            const el = event.currentTarget
            if (el.scrollHeight <= el.clientHeight) {
              return
            }
            const maxScrollTop = el.scrollHeight - el.clientHeight
            const nextScrollTop = Math.max(0, Math.min(maxScrollTop, el.scrollTop + event.deltaY))
            if (nextScrollTop === el.scrollTop) {
              const outer = findOuterVerticalScroller(el)
              if (outer) {
                const outerMax = outer.scrollHeight - outer.clientHeight
                const nextOuter = Math.max(0, Math.min(outerMax, outer.scrollTop + event.deltaY))
                if (nextOuter !== outer.scrollTop) {
                  event.preventDefault()
                  outer.scrollTop = nextOuter
                }
              }
            }
          }}
          className="scrollbar-sleek grid max-h-[146px] w-full grid-cols-[repeat(auto-fill,40px)] justify-center gap-1.5 overflow-y-auto rounded-lg border border-border/70 bg-muted/25 p-1.5"
        >
          {gridEntries.map(({ face, faceIndex }) => {
            const selected = faceIndex === safeIndex
            return (
              <button
                key={face.key}
                ref={(node) => {
                  if (node) {
                    gridButtonRefs.current.set(face.key, node)
                  } else {
                    gridButtonRefs.current.delete(face.key)
                  }
                }}
                type="button"
                data-face={selected ? undefined : face.key}
                data-grid-face={face.key}
                data-position={selected ? 'selected' : 'neighbour'}
                aria-label={face.label ?? face.key}
                aria-pressed={selected}
                onClick={() => {
                  if (selected) {
                    pick?.()
                  } else {
                    go(faceIndex)
                  }
                }}
                className={cn(
                  'flex size-10 cursor-pointer items-center justify-center rounded-lg outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50',
                  selected
                    ? 'ring-2 ring-foreground ring-offset-1 ring-offset-popover'
                    : 'opacity-85 hover:opacity-100'
                )}
              >
                {face.mascot ? (
                  <PixelMascotTile
                    id={face.mascot.id}
                    color={face.mascot.color}
                    outfit={null}
                    size="small"
                    className="size-9 rounded-md"
                  />
                ) : (
                  <BotAvatarTile
                    src={face.src}
                    fallback={face.fallback}
                    className="size-9 rounded-md text-sm"
                  />
                )}
              </button>
            )
          })}
        </div>
      ) : null}

      <span className="sr-only" aria-live="polite">
        {description}
      </span>
    </div>
  )
}
