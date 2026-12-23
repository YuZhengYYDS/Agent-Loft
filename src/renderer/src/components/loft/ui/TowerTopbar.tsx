import {
  AlertCircle,
  Crown,
  HelpCircle,
  Layers,
  Pause,
  Play,
  Plus,
  Sparkles,
  X
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DialogClose, DialogTitle } from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import type { TowerFloorView, TowerMemberView, TowerView } from '../tower-view-contract'
import { TowerBrandIcon, TowerStatusGlyph } from './TowerBrandIcon'
import { TowerSearchControl } from './TowerSearchControl'
import { formatFloorTitle } from './tower-presentation'

export type TowerTopbarProps = {
  counts: TowerView['counts']
  floors: readonly TowerFloorView[]
  members: readonly TowerMemberView[]
  hasCommander: boolean
  paused: boolean
  eventAnimations: boolean
  reducedMotion: boolean
  searchOpen: boolean
  searchQuery: string
  onSearchOpenChange: (open: boolean) => void
  onSearchQueryChange: (query: string) => void
  onJumpToFloor: (floor: number) => void
  onJumpToCommander: () => void
  onJumpToNextNeedsInput: () => void
  onJumpToNextFailed: () => void
  onSelectMember: (memberId: string) => void
  onTogglePaused: () => void
  onToggleEventAnimations: () => void
  onRequestAddMember: () => void
}

function floorSummary(floor: TowerFloorView): {
  occupied: number
  needsInput: number
  failed: number
} {
  if (floor.kind === 'commander') {
    const member = floor.commander
    return {
      occupied: member ? 1 : 0,
      needsInput: member?.status === 'needs-input' ? 1 : 0,
      failed: member?.status === 'failed' ? 1 : 0
    }
  }
  let occupied = 0
  let needsInput = 0
  let failed = 0
  for (const member of floor.seats) {
    if (!member) {
      continue
    }
    occupied += 1
    if (member.status === 'needs-input') {
      needsInput += 1
    } else if (member.status === 'failed') {
      failed += 1
    }
  }
  return { occupied, needsInput, failed }
}

export function TowerTopbar({
  counts,
  floors,
  members,
  hasCommander,
  paused,
  eventAnimations,
  reducedMotion,
  searchOpen,
  searchQuery,
  onSearchOpenChange,
  onSearchQueryChange,
  onJumpToFloor,
  onJumpToCommander,
  onJumpToNextNeedsInput,
  onJumpToNextFailed,
  onSelectMember,
  onTogglePaused,
  onToggleEventAnimations,
  onRequestAddMember
}: TowerTopbarProps): React.JSX.Element {
  const t = useTranslate()
  const effectivePaused = paused || reducedMotion
  const effectiveEventAnim = eventAnimations && !effectivePaused

  return (
    <header className="tower-topbar border-b border-border bg-background">
      <div className="tower-topbar-brand">
        <TowerBrandIcon className="tower-topbar-logo size-6 shrink-0" />
        <div className="tower-topbar-title-group flex min-w-0 items-center gap-2 overflow-hidden">
          <span className="tower-topbar-brand-name shrink-0 whitespace-nowrap text-[15px] font-bold tracking-tight text-foreground">
            Agent Loft
          </span>
          <span aria-hidden="true" className="h-4 w-px shrink-0 bg-border" />
          <span className="tower-topbar-title-text min-w-0">
            <DialogTitle size="compact">{t('tower.title', 'Pixel Office')}</DialogTitle>
          </span>
        </div>
        <div className="tower-topbar-counts flex shrink-0 items-center gap-2 pl-1 text-xs tabular-nums whitespace-nowrap text-muted-foreground">
          <span data-tower-count="members" className="inline-flex items-center gap-0.5">
            <span>{counts.members}</span>
            <span className="tower-count-word">{t('tower.counts.membersUnit', 'members')}</span>
          </span>
          <span
            data-tower-count="working"
            className="inline-flex items-center gap-1 text-muted-foreground"
          >
            <TowerStatusGlyph status="running" compact muted={counts.working === 0} />
            <span>{counts.working}</span>
            <span className="tower-count-word">{t('tower.counts.workingUnit', 'working')}</span>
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
            <span>{counts.needsInput}</span>
            <span className="tower-count-word">
              {t('tower.counts.needsInputUnit', 'needs input')}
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
            <span>{counts.failed}</span>
            <span className="tower-count-word">{t('tower.counts.failedUnit', 'failed')}</span>
          </span>
        </div>
      </div>

      <div className="tower-topbar-controls">
        {floors.length > 0 && (
          <DropdownMenu>
            <Tooltip>
              <TooltipTrigger asChild>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    data-tower-nav="floors"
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
            <DropdownMenuContent align="end" className="min-w-56">
              <div className="max-h-72 overflow-y-auto scrollbar-sleek">
                {floors.map((floor) => {
                  const summary = floorSummary(floor)
                  return (
                    <DropdownMenuItem
                      key={`${floor.kind}-${floor.floor}`}
                      onSelect={() => onJumpToFloor(floor.floor)}
                    >
                      <span className="min-w-0 flex-1 truncate">
                        {formatFloorTitle(floor.floor, floor.kind, t)}
                      </span>
                      <span className="ml-2 inline-flex shrink-0 items-center gap-1.5 text-2xs tabular-nums text-muted-foreground">
                        {summary.needsInput > 0 && (
                          <TowerStatusGlyph status="needs-input" compact />
                        )}
                        {summary.failed > 0 && <TowerStatusGlyph status="failed" compact />}
                        <span>{summary.occupied}</span>
                      </span>
                    </DropdownMenuItem>
                  )
                })}
              </div>
            </DropdownMenuContent>
          </DropdownMenu>
        )}

        <TowerSearchControl
          members={members}
          open={searchOpen}
          query={searchQuery}
          onOpenChange={onSearchOpenChange}
          onQueryChange={onSearchQueryChange}
          onSelectMember={onSelectMember}
        />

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

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              disabled={counts.needsInput === 0}
              aria-label={t('tower.nav.nextNeedsInput', 'Locate next needing input')}
              data-tower-nav="next-needs-input"
              onClick={onJumpToNextNeedsInput}
            >
              <HelpCircle
                data-status="needs-input"
                className={counts.needsInput > 0 ? 'tower-status-text size-4' : 'size-4'}
              />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="bottom" sideOffset={4}>
            {t('tower.nav.nextNeedsInput', 'Locate next needing input')}
          </TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              disabled={counts.failed === 0}
              aria-label={t('tower.nav.nextFailed', 'Locate next failed')}
              data-tower-nav="next-failed"
              onClick={onJumpToNextFailed}
            >
              <AlertCircle
                data-status="failed"
                className={counts.failed > 0 ? 'tower-status-text size-4' : 'size-4'}
              />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="bottom" sideOffset={4}>
            {t('tower.nav.nextFailed', 'Locate next failed')}
          </TooltipContent>
        </Tooltip>

        <span aria-hidden="true" className="mx-0.5 h-4 w-px shrink-0 bg-border" />

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              aria-pressed={effectiveEventAnim}
              disabled={reducedMotion}
              aria-label={t('tower.animation.eventsToggle', 'Event animations')}
              data-tower-toggle="event-animations"
              onClick={onToggleEventAnimations}
            >
              <Sparkles className={effectiveEventAnim ? 'size-4' : 'size-4 opacity-40'} />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="bottom" sideOffset={4}>
            {effectiveEventAnim
              ? t('tower.animation.eventsOn', 'Event animations on')
              : t('tower.animation.eventsOff', 'Event animations off')}
          </TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              aria-pressed={effectivePaused}
              disabled={reducedMotion}
              aria-label={
                effectivePaused
                  ? t('tower.animation.resume', 'Resume animation')
                  : t('tower.animation.pause', 'Pause animation')
              }
              data-tower-toggle="pause-animations"
              onClick={onTogglePaused}
            >
              {effectivePaused ? <Play className="size-3.5" /> : <Pause className="size-3.5" />}
              <span className="tower-pause-label whitespace-nowrap">
                {effectivePaused
                  ? t('tower.animation.resume', 'Resume animation')
                  : t('tower.animation.pause', 'Pause animation')}
              </span>
            </Button>
          </TooltipTrigger>
          <TooltipContent side="bottom" sideOffset={4}>
            {reducedMotion
              ? t('tower.animation.reducedMotion', 'Paused by system reduced motion')
              : effectivePaused
                ? t('tower.animation.resume', 'Resume animation')
                : t('tower.animation.pause', 'Pause animation')}
          </TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              onClick={onRequestAddMember}
              aria-label={t('tower.actions.addMember', 'Add member')}
              data-tower-add-member=""
              className="tower-brand-btn inline-flex h-8 shrink-0 items-center justify-center gap-1 rounded-md px-2.5 text-xs font-semibold whitespace-nowrap"
            >
              <Plus className="size-3.5 shrink-0" />
              <span className="tower-add-member-label">
                {t('tower.actions.addMember', 'Add member')}
              </span>
            </button>
          </TooltipTrigger>
          <TooltipContent side="bottom" sideOffset={4}>
            {t('tower.actions.addMember', 'Add member')}
          </TooltipContent>
        </Tooltip>
      </div>

      <div className="tower-topbar-close">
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
