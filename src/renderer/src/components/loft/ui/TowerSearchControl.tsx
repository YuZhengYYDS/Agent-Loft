import { useEffect, useMemo, useRef, useState } from 'react'
import { Search, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import type { TowerMemberView } from '../tower-view-contract'
import { TowerStatusGlyph } from './TowerBrandIcon'
import {
  duplicateMemberNameSet,
  filterTowerMembers,
  formatMemberLocation
} from './tower-presentation'

export type TowerSearchControlProps = {
  members: readonly TowerMemberView[]
  open: boolean
  query: string
  onOpenChange: (open: boolean) => void
  onQueryChange: (query: string) => void
  onSelectMember: (memberId: string) => void
}

export function TowerSearchControl({
  members,
  open,
  query,
  onOpenChange,
  onQueryChange,
  onSelectMember
}: TowerSearchControlProps): React.JSX.Element {
  const t = useTranslate()
  const inputRef = useRef<HTMLInputElement>(null)
  const optionRefs = useRef<Map<number, HTMLButtonElement>>(new Map())
  const [activeIndex, setActiveIndex] = useState(0)

  useEffect(() => {
    if (open) {
      inputRef.current?.focus()
    }
  }, [open])

  const matches = useMemo(
    () => (query.trim() ? filterTowerMembers(members, query, t) : []),
    [members, query, t]
  )
  const duplicateNames = useMemo(() => duplicateMemberNameSet(members), [members])
  const clampedActiveIndex = matches.length === 0 ? 0 : Math.min(activeIndex, matches.length - 1)

  useEffect(() => {
    if (!open || matches.length === 0) {
      return
    }
    const activeOption = optionRefs.current.get(clampedActiveIndex)
    if (activeOption && typeof activeOption.scrollIntoView === 'function') {
      activeOption.scrollIntoView({ block: 'nearest' })
    }
  }, [clampedActiveIndex, matches.length, open])

  const pickMatch = (member: TowerMemberView): void => {
    onSelectMember(member.memberId)
    onQueryChange('')
    onOpenChange(false)
    setActiveIndex(0)
  }

  return (
    <div className="relative flex items-center">
      {open ? (
        <div className="relative flex items-center gap-1">
          <Input
            ref={inputRef}
            density="compact"
            value={query}
            onChange={(event) => {
              onQueryChange(event.target.value)
              setActiveIndex(0)
            }}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.preventDefault()
                event.stopPropagation()
                onQueryChange('')
                onOpenChange(false)
                setActiveIndex(0)
              } else if (event.key === 'ArrowDown' && matches.length > 0) {
                event.preventDefault()
                setActiveIndex((prev) => (prev + 1) % matches.length)
              } else if (event.key === 'ArrowUp' && matches.length > 0) {
                event.preventDefault()
                setActiveIndex((prev) => (prev - 1 + matches.length) % matches.length)
              } else if (event.key === 'Enter' && matches[clampedActiveIndex]) {
                event.preventDefault()
                pickMatch(matches[clampedActiveIndex])
              }
            }}
            placeholder={t('tower.search.placeholder', 'Find member or ID')}
            aria-label={t('tower.search.label', 'Search members')}
            className="w-48"
          />
          <Button
            type="button"
            size="icon-xs"
            variant="ghost"
            aria-label={t('tower.search.close', 'Close search')}
            onClick={() => {
              onQueryChange('')
              onOpenChange(false)
              setActiveIndex(0)
            }}
          >
            <X className="size-3.5" />
          </Button>
          {query.trim() && (
            <div
              role="listbox"
              aria-label={t('tower.search.resultsAria', 'Matching members')}
              data-tower-search-results=""
              className="scrollbar-sleek absolute top-full right-0 z-30 mt-1.5 max-h-72 w-72 overflow-y-auto rounded-lg border border-border bg-popover p-1 text-popover-foreground shadow-floating"
            >
              {matches.length > 0 ? (
                matches.map((member, index) => {
                  const active = index === clampedActiveIndex
                  const isDuplicate = duplicateNames.has(member.name.trim().toLowerCase())
                  return (
                    <button
                      key={member.memberId}
                      ref={(el) => {
                        if (el) {
                          optionRefs.current.set(index, el)
                        } else {
                          optionRefs.current.delete(index)
                        }
                      }}
                      type="button"
                      role="option"
                      aria-selected={active}
                      data-tower-search-result={member.memberId}
                      onMouseEnter={() => setActiveIndex(index)}
                      onClick={() => pickMatch(member)}
                      className={
                        active
                          ? 'flex w-full items-start gap-2 rounded-md bg-accent px-2 py-1.5 text-left text-xs text-accent-foreground focus-visible:outline-none'
                          : 'flex w-full items-start gap-2 rounded-md px-2 py-1.5 text-left text-xs hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none'
                      }
                    >
                      <span className="mt-0.5 shrink-0">
                        <TowerStatusGlyph status={member.status} compact />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5">
                          <span className="truncate font-medium">{member.name}</span>
                          <span className="ml-auto shrink-0 font-mono text-3xs text-muted-foreground">
                            {member.employeeNo}
                          </span>
                        </span>
                        <span className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-2xs text-muted-foreground">
                          <span>{formatMemberLocation(member, t)}</span>
                          {member.hostLabel && <span>· {member.hostLabel}</span>}
                          {isDuplicate && member.model && <span>· {member.model}</span>}
                        </span>
                      </span>
                    </button>
                  )
                })
              ) : (
                <div className="px-2 py-2.5 text-center text-xs text-muted-foreground">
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
              data-tower-search-trigger=""
              aria-label={t('tower.search.label', 'Search members')}
              onClick={() => onOpenChange(true)}
            >
              <Search className="size-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="bottom" sideOffset={4}>
            {t('tower.search.shortcutTooltip', 'Search members (/)')}
          </TooltipContent>
        </Tooltip>
      )}
    </div>
  )
}
