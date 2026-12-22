import './tower.css'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DialogContent, DialogDescription } from '@/components/ui/dialog'
import { LoadingSpinner } from '@/components/ui/LoadingSpinner'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import type { TowerCommanderBoard, TowerMemberView, TowerShellProps } from '../tower-view-contract'
import { TowerEmployeeBadge } from './TowerEmployeeBadge'
import { TowerMemberDetails } from './TowerMemberDetails'
import { TowerMemberDirectory } from './TowerMemberDirectory'
import { TowerTopbar } from './TowerTopbar'
import { TowerViewport, type TowerViewportHandle } from './TowerViewport'
import { prefersReducedMotion, readDocumentTheme } from './tower-ui-helpers'

function useDocumentTheme(): 'light' | 'dark' {
  const [theme, setTheme] = useState<'light' | 'dark'>(readDocumentTheme)
  useEffect(() => {
    if (typeof document === 'undefined') {
      return
    }
    const sync = (): void => setTheme(readDocumentTheme())
    sync()
    const observer = new MutationObserver(sync)
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
    return () => observer.disconnect()
  }, [])
  return theme
}

function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(prefersReducedMotion)
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return
    }
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onChange = (): void => setReduced(media.matches)
    onChange()
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [])
  return reduced
}

export function TowerShell({
  view,
  actions,
  scene,
  people,
  onLeave,
  initialSelection = null
}: TowerShellProps): React.JSX.Element {
  const t = useTranslate()
  const theme = useDocumentTheme()
  const reducedMotion = useReducedMotion()
  const viewportRef = useRef<TowerViewportHandle | null>(null)

  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(initialSelection)
  const [searchOpen, setSearchOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [paused, setPaused] = useState(false)
  const [sessionClosedNotice, setSessionClosedNotice] = useState(false)

  const memberById = useMemo(() => {
    const map = new Map<string, TowerMemberView>()
    for (const member of view.members) {
      map.set(member.memberId, member)
    }
    return map
  }, [view.members])

  const memberNameById = useMemo(() => {
    const map = new Map<string, string>()
    for (const member of view.members) {
      map.set(member.memberId, member.name)
    }
    return map
  }, [view.members])

  const commanderFloor = useMemo(
    () => view.floors.find((floor) => floor.kind === 'commander') ?? null,
    [view.floors]
  )
  const commanderMember = commanderFloor?.kind === 'commander' ? commanderFloor.commander : null
  const commanderBoard: TowerCommanderBoard | null =
    commanderFloor?.kind === 'commander' ? commanderFloor.board : null

  const selectedMember = selectedMemberId ? (memberById.get(selectedMemberId) ?? null) : null
  const animate = !paused && !reducedMotion

  const handleSelectMember = useCallback(
    (memberId: string) => {
      setSessionClosedNotice(false)
      setSelectedMemberId(memberId)
      const target = memberById.get(memberId)
      if (target) {
        viewportRef.current?.scrollToFloor(target.floor)
      }
    },
    [memberById]
  )

  const handleJumpToFloor = useCallback((floor: number) => {
    viewportRef.current?.scrollToFloor(floor)
  }, [])

  const handleJumpToCommander = useCallback(() => {
    if (commanderMember) {
      handleSelectMember(commanderMember.memberId)
    } else if (commanderFloor) {
      viewportRef.current?.scrollToFloor(commanderFloor.floor)
    }
  }, [commanderFloor, commanderMember, handleSelectMember])

  const handleSelectCommanderBoard = useCallback(() => {
    if (commanderMember) {
      handleSelectMember(commanderMember.memberId)
    }
  }, [commanderMember, handleSelectMember])

  const handleSelectEmptySeat = useCallback((_floor: number, _seatIndex: number | 'commander') => {
    // M1 static prototype: empty seat action opens the directory until M3 add-member modal lands.
    setSessionClosedNotice(false)
    setSelectedMemberId(null)
  }, [])

  const handleRequestAddMember = useCallback(() => {
    // M1 static prototype: add-member flow connects in M3.
    setSessionClosedNotice(false)
    setSelectedMemberId(null)
  }, [])

  const handleOpenSession = useCallback(
    (sessionId: string) => {
      if (actions.openSession(sessionId)) {
        setSessionClosedNotice(false)
        onLeave()
      } else {
        setSessionClosedNotice(true)
      }
    },
    [actions, onLeave]
  )

  const handleOpenHome = useCallback(
    (memberId: string) => {
      if (actions.openHome(memberId)) {
        setSessionClosedNotice(false)
        onLeave()
      } else {
        setSessionClosedNotice(true)
      }
    },
    [actions, onLeave]
  )

  return (
    <DialogContent
      surface="opaque-panel"
      showCloseButton={false}
      data-office-view=""
      onOpenAutoFocus={(event) => {
        event.preventDefault()
        if (event.currentTarget instanceof HTMLElement) {
          event.currentTarget.focus({ preventScroll: true })
        }
      }}
      className="flex h-[min(calc(100%-1.5rem),980px)] w-[min(calc(100%-1.5rem),1500px)] max-w-none flex-col overflow-hidden sm:max-w-none"
    >
      <div className="tower-shell flex min-h-0 flex-1 flex-col">
        <DialogDescription className="sr-only">
          {t(
            'tower.description',
            'Interactive multi-floor pixel office displaying agent status, desks, and employee badges.'
          )}
        </DialogDescription>

        <TowerTopbar
          counts={view.counts}
          floors={view.floors}
          members={view.members}
          hasCommander={commanderFloor !== null}
          paused={paused}
          reducedMotion={reducedMotion}
          searchOpen={searchOpen}
          searchQuery={searchQuery}
          onSearchOpenChange={setSearchOpen}
          onSearchQueryChange={setSearchQuery}
          onJumpToFloor={handleJumpToFloor}
          onJumpToCommander={handleJumpToCommander}
          onSelectMember={handleSelectMember}
          onTogglePaused={() => setPaused((prev) => !prev)}
          onRequestAddMember={handleRequestAddMember}
        />

        {!view.ready ? (
          <div
            role="status"
            className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 p-8 text-sm text-muted-foreground"
          >
            <LoadingSpinner />
            <span>{t('tower.loading', 'Loading Pixel Office…')}</span>
          </div>
        ) : (
          <div className="tower-body scrollbar-sleek">
            <TowerViewport
              ref={viewportRef}
              floors={view.floors}
              scene={scene}
              theme={theme}
              animate={animate}
              selectedMemberId={selectedMember?.memberId ?? null}
              onSelectMember={handleSelectMember}
              onSelectEmptySeat={handleSelectEmptySeat}
              onSelectCommanderBoard={handleSelectCommanderBoard}
            />

            <aside
              aria-label={
                selectedMember
                  ? t('tower.panel.memberDetailsAria', 'Member details')
                  : t('tower.panel.directoryAria', 'Member directory')
              }
              className="tower-side-panel scrollbar-sleek relative flex min-h-0 flex-col px-5 pb-5"
            >
              {selectedMember ? (
                <>
                  <div className="absolute top-2.5 left-2.5 z-20">
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          type="button"
                          size="icon-xs"
                          variant="ghost"
                          aria-label={t('tower.directory.showAll', 'All members')}
                          onClick={() => {
                            setSessionClosedNotice(false)
                            setSelectedMemberId(null)
                          }}
                        >
                          <ChevronLeft className="size-4" />
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent side="right" sideOffset={4}>
                        {t('tower.directory.showAll', 'All members')}
                      </TooltipContent>
                    </Tooltip>
                  </div>
                  <TowerEmployeeBadge member={selectedMember} people={people} />
                  <TowerMemberDetails
                    member={selectedMember}
                    commanderBoard={commanderBoard}
                    memberNameById={memberNameById}
                    sessionClosedNotice={sessionClosedNotice}
                    onOpenSession={handleOpenSession}
                    onOpenHome={handleOpenHome}
                    onSelectMember={handleSelectMember}
                  />
                </>
              ) : (
                <TowerMemberDirectory
                  floors={view.floors}
                  people={people}
                  onSelectMember={handleSelectMember}
                />
              )}
            </aside>
          </div>
        )}
      </div>
    </DialogContent>
  )
}
