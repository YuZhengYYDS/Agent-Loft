import { useEffect, useRef } from 'react'
import { Crown, Layers, Pause, Play, Plus, Search, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DialogClose, DialogTitle } from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import type { TowerFloorView, TowerMemberView, TowerView } from '../tower-view-contract'
import { TowerBrandIcon, TowerStatusGlyph } from './TowerBrandIcon'
import { filterTowerMembers, formatFloorTitle } from './tower-ui-helpers'

export type TowerTopbarProps = {
  counts: TowerView['counts']
  floors: readonly TowerFloorView[]
  members: readonly TowerMemberView[]
  hasCommander: boolean
  paused: boolean
  reducedMotion: boolean
  searchOpen: boolean
  searchQuery: string
  onSearchOpenChange: (open: boolean) => void
  onSearchQueryChange: (query: string) => void
  onJumpToFloor: (floor: number) => void
  onJumpToCommander: () => void
  onSelectMember: (memberId: string) => void
  onTogglePaused: () => void
  onRequestAddMember: () => void
}

export function TowerTopbar({
  counts,
  floors,
  members,
  hasCommander,
  paused,
  reducedMotion,
  searchOpen,
  searchQuery,
  onSearchOpenChange,
  onSearchQueryChange,
  onJumpToFloor,
  onJumpToCommander,
  onSelectMember,
  onTogglePaused,
  onRequestAddMember
}: TowerTopbarProps): React.JSX.Element {
  const t = useTranslate()
  const searchInputRef = useRef<HTMLInputElement>(null)
  const effectivePaused = paused || reducedMotion

  useEffect(() => {
    if (searchOpen) {
      searchInputRef.current?.focus()
    }
  }, [searchOpen])

  const matches = searchQuery.trim() ? filterTowerMembers(members, searchQuery).slice(0, 6) : []

  return (
    <header className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-border bg-background px-4 py-2.5">
      <div className="flex min-w-0 items-center gap-2.5">
        <TowerBrandIcon className="size-7" />
        <span className="text-[15px] font-bold tracking-tight text-foreground">Agent Loft</span>
        <span aria-hidden="true" className="h-4 w-px bg-border" />
        <DialogTitle size="compact">{t('tower.title', 'Pixel Office')}</DialogTitle>
        <div className="flex flex-wrap items-center gap-2.5 pl-1 text-xs tabular-nums text-muted-foreground">
          <span data-tower-count="members">
            {t('tower.counts.members', '{{count}} members', { count: counts.members })}
          </span>
          <span
            data-tower-count="working"
            className="inline-flex items-center gap-1 text-muted-foreground"
          >
            <TowerStatusGlyph status="running" compact muted={counts.working === 0} />
            <span>{t('tower.counts.working', '{{count}} working', { count: counts.working })}</span>
          </span>
          <span
            data-tower-count="needs-input"
            className={
              counts.needsInput > 0
                ? 'inline-flex items-center gap-1 font-medium text-foreground'
                : 'inline-flex items-center gap-1 text-muted-foreground'
            }
          >
            <TowerStatusGlyph status="needs-input" compact muted={counts.needsInput === 0} />
            <span>
              {t('tower.counts.needsInput', '{{count}} needs input', {
                count: counts.needsInput
              })}
            </span>
          </span>
          <span
            data-tower-count="failed"
            className={
              counts.failed > 0
                ? 'inline-flex items-center gap-1 font-medium text-foreground'
                : 'inline-flex items-center gap-1 text-muted-foreground'
            }
          >
            <TowerStatusGlyph status="failed" compact muted={counts.failed === 0} />
            <span>{t('tower.counts.failed', '{{count}} failed', { count: counts.failed })}</span>
          </span>
        </div>
      </div>

      <div className="ml-auto flex flex-wrap items-center gap-1.5">
        {floors.length > 0 && (
          <DropdownMenu>
            <Tooltip>
              <TooltipTrigger asChild>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    aria-label={t('tower.nav.floors', 'Jump to floor')}
                  >
                    <Layers className="size-4" />
                    <span className="text-xs tabular-nums">{floors.length}F</span>
                  </Button>
                </DropdownMenuTrigger>
              </TooltipTrigger>
              <TooltipContent side="bottom" sideOffset={4}>
                {t('tower.nav.floors', 'Jump to floor')}
              </TooltipContent>
            </Tooltip>
            <DropdownMenuContent align="end">
              {floors.map((floor) => (
                <DropdownMenuItem key={floor.floor} onSelect={() => onJumpToFloor(floor.floor)}>
                  {formatFloorTitle(floor.floor, floor.kind, t)}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}

        <div className="relative flex items-center">
          {searchOpen ? (
            <div className="relative flex items-center gap-1">
              <Input
                ref={searchInputRef}
                density="compact"
                value={searchQuery}
                onChange={(event) => onSearchQueryChange(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Escape') {
                    event.stopPropagation()
                    onSearchQueryChange('')
                    onSearchOpenChange(false)
                  } else if (event.key === 'Enter' && matches[0]) {
                    onSelectMember(matches[0].memberId)
                    onSearchQueryChange('')
                    onSearchOpenChange(false)
                  }
                }}
                placeholder={t('tower.search.placeholder', 'Find member or ID')}
                aria-label={t('tower.search.label', 'Search members')}
                className="w-44"
              />
              <Button
                type="button"
                size="icon-xs"
                variant="ghost"
                aria-label={t('tower.search.close', 'Close search')}
                onClick={() => {
                  onSearchQueryChange('')
                  onSearchOpenChange(false)
                }}
              >
                <X className="size-3.5" />
              </Button>
              {searchQuery.trim() && (
                <div className="absolute top-full right-0 z-30 mt-1.5 w-60 rounded-lg border border-border bg-popover p-1 text-popover-foreground shadow-floating">
                  {matches.length > 0 ? (
                    matches.map((member) => (
                      <button
                        key={member.memberId}
                        type="button"
                        onClick={() => {
                          onSelectMember(member.memberId)
                          onSearchQueryChange('')
                          onSearchOpenChange(false)
                        }}
                        className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                      >
                        <TowerStatusGlyph status={member.status} compact />
                        <span className="min-w-0 flex-1 truncate font-medium">{member.name}</span>
                        <span className="shrink-0 font-mono text-2xs text-muted-foreground">
                          {member.employeeNo}
                        </span>
                      </button>
                    ))
                  ) : (
                    <div className="px-2 py-2 text-xs text-muted-foreground">
                      {t('tower.search.empty', 'No matching members')}
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  aria-label={t('tower.search.label', 'Search members')}
                  onClick={() => onSearchOpenChange(true)}
                >
                  <Search className="size-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="bottom" sideOffset={4}>
                {t('tower.search.label', 'Search members')}
              </TooltipContent>
            </Tooltip>
          )}
        </div>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              disabled={!hasCommander}
              aria-label={t('tower.nav.commander', 'Jump to commander')}
              onClick={onJumpToCommander}
            >
              <Crown className="size-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="bottom" sideOffset={4}>
            {t('tower.nav.commander', 'Jump to commander')}
          </TooltipContent>
        </Tooltip>

        <span aria-hidden="true" className="mx-0.5 h-4 w-px bg-border" />

        <Button
          type="button"
          size="sm"
          variant="ghost"
          aria-pressed={effectivePaused}
          disabled={reducedMotion}
          onClick={onTogglePaused}
          title={
            reducedMotion
              ? t('tower.animation.reducedMotion', 'Paused by system reduced motion')
              : undefined
          }
        >
          {effectivePaused ? <Play className="size-3.5" /> : <Pause className="size-3.5" />}
          <span>
            {effectivePaused
              ? t('tower.animation.resume', 'Resume animation')
              : t('tower.animation.pause', 'Pause animation')}
          </span>
        </Button>

        <button
          type="button"
          onClick={onRequestAddMember}
          className="tower-brand-btn inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-semibold"
        >
          <Plus className="size-3.5" />
          <span>{t('tower.actions.addMember', 'Add member')}</span>
        </button>

        <DialogClose asChild>
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            aria-label={t('tower.actions.close', 'Close Pixel Office')}
          >
            <X className="size-4" />
          </Button>
        </DialogClose>
      </div>
    </header>
  )
}
