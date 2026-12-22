import './tower.css'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DialogContent, DialogDescription } from '@/components/ui/dialog'
import { LoadingSpinner } from '@/components/ui/LoadingSpinner'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import type { TowerCollabEvent } from '../../../../../shared/tower/tower-collab-contract'
import type { TowerSeatIndex, TowerSeatRef } from '../../../../../shared/tower/tower-state-contract'
import type { TowerCommanderBoard, TowerShellProps } from '../tower-view-contract'
import { TowerAddMemberDialog } from './TowerAddMemberDialog'
import { TowerEmployeeBadge } from './TowerEmployeeBadge'
import { TowerMemberDetails } from './TowerMemberDetails'
import { TowerMemberDirectory } from './TowerMemberDirectory'
import { TowerTopbar } from './TowerTopbar'
import { TowerVacantCommanderCard } from './TowerVacantCommanderCard'
import { TowerViewport, type TowerViewportHandle } from './TowerViewport'
import {
  createBoundedIdSet,
  shouldAnimateCollabEvent,
  TOWER_COLLAB_FEED_LIMIT
} from './tower-collab-runner'
import { findNextMemberByStatus, isEditableKeyboardTarget } from './tower-navigation'
import { useTowerPreferences } from './tower-preferences'
import { useTowerEnvironment } from './use-tower-environment'
import { useTowerMemberActionLocks } from './use-tower-member-locks'

export function TowerShell({
  view,
  actions,
  scene,
  people,
  subscribeCollab,
  onLeave,
  initialSelection = null
}: TowerShellProps): React.JSX.Element {
  const t = useTranslate()
  const { theme, reducedMotion } = useTowerEnvironment()
  const { paused, eventAnimations, setPaused, setEventAnimations } = useTowerPreferences()

  const viewportRef = useRef<TowerViewportHandle | null>(null)
  const boardRef = useRef<HTMLElement | null>(null)
  const seenCollabIdsRef = useRef(createBoundedIdSet())

  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(initialSelection)
  const [searchOpen, setSearchOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [sessionClosedNotice, setSessionClosedNotice] = useState(false)
  const [panelNotice, setPanelNotice] = useState<string | null>(null)
  const [addMemberOpen, setAddMemberOpen] = useState(false)
  const [addTargetSeat, setAddTargetSeat] = useState<TowerSeatRef | null>(null)
  const [assignCommanderFocus, setAssignCommanderFocus] = useState(false)
  const [badgeSubDialogOpen, setBadgeSubDialogOpen] = useState(false)
  const [liveCollabEvents, setLiveCollabEvents] = useState<readonly TowerCollabEvent[]>([])

  const memberById = useMemo(
    () => new Map(view.members.map((member) => [member.memberId, member])),
    [view.members]
  )
  const memberNameById = useMemo(
    () => new Map(view.members.map((member) => [member.memberId, member.name])),
    [view.members]
  )
  const commanderFloor = useMemo(
    () => view.floors.find((floor) => floor.kind === 'commander') ?? null,
    [view.floors]
  )
  const commanderMember = commanderFloor?.kind === 'commander' ? commanderFloor.commander : null
  const commanderBoard: TowerCommanderBoard | null =
    commanderFloor?.kind === 'commander' ? commanderFloor.board : null

  const { lockedActions, pendingMemberIds } = useTowerMemberActionLocks(
    actions,
    commanderMember?.memberId ?? null
  )

  const selectedMember = selectedMemberId ? (memberById.get(selectedMemberId) ?? null) : null
  const animate = !paused && !reducedMotion

  const collabEnvRef = useRef({ memberById, animate, eventAnimations })
  collabEnvRef.current = { memberById, animate, eventAnimations }

  useEffect(() => {
    if (!subscribeCollab) {
      return
    }
    const seen = seenCollabIdsRef.current
    const unsubscribe = subscribeCollab((event) => {
      const alreadySeen = seen.has(event.id)
      seen.add(event.id)
      if (!alreadySeen) {
        setLiveCollabEvents((prev) => [event, ...prev].slice(0, TOWER_COLLAB_FEED_LIMIT))
      }
      const env = collabEnvRef.current
      if (
        shouldAnimateCollabEvent(event, {
          now: Date.now(),
          animate: env.animate,
          eventAnimations: env.eventAnimations,
          alreadySeen
        })
      ) {
        viewportRef.current?.playCollabEvent(event, env.memberById)
      }
    })
    return () => unsubscribe()
  }, [subscribeCollab])

  const handleSelectMember = useCallback(
    (memberId: string) => {
      setSessionClosedNotice(false)
      setPanelNotice(null)
      setAssignCommanderFocus(false)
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
      setSelectedMemberId(null)
      setAssignCommanderFocus(true)
      viewportRef.current?.scrollToFloor(commanderFloor.floor)
    }
  }, [commanderFloor, commanderMember, handleSelectMember])

  const handleJumpToNextNeedsInput = useCallback(() => {
    const next = findNextMemberByStatus(view.members, 'needs-input', selectedMemberId)
    if (next) {
      handleSelectMember(next.memberId)
    }
  }, [handleSelectMember, selectedMemberId, view.members])

  const handleJumpToNextFailed = useCallback(() => {
    const next = findNextMemberByStatus(view.members, 'failed', selectedMemberId)
    if (next) {
      handleSelectMember(next.memberId)
    }
  }, [handleSelectMember, selectedMemberId, view.members])

  const handleSelectCommanderBoard = useCallback(() => {
    if (!commanderMember) {
      return
    }
    handleSelectMember(commanderMember.memberId)
    window.requestAnimationFrame(() => {
      boardRef.current?.scrollIntoView({
        block: 'nearest',
        behavior: animate ? 'smooth' : 'auto'
      })
      boardRef.current?.focus({ preventScroll: true })
    })
  }, [animate, commanderMember, handleSelectMember])

  const handleSelectEmptySeat = useCallback((floor: number, seatIndex: number | 'commander') => {
    setSessionClosedNotice(false)
    setPanelNotice(null)
    if (seatIndex === 'commander') {
      setSelectedMemberId(null)
      setAssignCommanderFocus(true)
      return
    }
    setAddTargetSeat({ floor, seat: seatIndex as TowerSeatIndex })
    setAddMemberOpen(true)
  }, [])

  const handleRequestAddMember = useCallback(() => {
    setSessionClosedNotice(false)
    setPanelNotice(null)
    setAddTargetSeat(null)
    setAddMemberOpen(true)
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

  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      if (
        event.key === '/' &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey &&
        !addMemberOpen &&
        !badgeSubDialogOpen &&
        !isEditableKeyboardTarget(event.target)
      ) {
        event.preventDefault()
        setSearchOpen(true)
      }
    },
    [addMemberOpen, badgeSubDialogOpen]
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
      onEscapeKeyDown={(event) => {
        if (searchOpen) {
          event.preventDefault()
          setSearchQuery('')
          setSearchOpen(false)
        } else if (addMemberOpen || badgeSubDialogOpen) {
          event.preventDefault()
        }
      }}
      className="flex h-[min(calc(100%-1.5rem),980px)] w-[min(calc(100%-1.5rem),1500px)] max-w-none flex-col overflow-hidden sm:max-w-none"
    >
      <div className="tower-shell flex min-h-0 flex-1 flex-col" onKeyDown={handleKeyDown}>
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
          eventAnimations={eventAnimations}
          reducedMotion={reducedMotion}
          searchOpen={searchOpen}
          searchQuery={searchQuery}
          onSearchOpenChange={setSearchOpen}
          onSearchQueryChange={setSearchQuery}
          onJumpToFloor={handleJumpToFloor}
          onJumpToCommander={handleJumpToCommander}
          onJumpToNextNeedsInput={handleJumpToNextNeedsInput}
          onJumpToNextFailed={handleJumpToNextFailed}
          onSelectMember={handleSelectMember}
          onTogglePaused={() => setPaused(!paused)}
          onToggleEventAnimations={() => setEventAnimations(!eventAnimations)}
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
              teamCounts={view.counts}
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
                            setPanelNotice(null)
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
                  <TowerEmployeeBadge
                    member={selectedMember}
                    floors={view.floors}
                    people={people}
                    actions={lockedActions}
                    actionBusy={pendingMemberIds.has(selectedMember.memberId)}
                    onOpenSubDialogChange={setBadgeSubDialogOpen}
                    onRemoved={() => setSelectedMemberId(null)}
                  />
                  <TowerMemberDetails
                    member={selectedMember}
                    members={view.members}
                    commanderBoard={commanderBoard}
                    liveEvents={liveCollabEvents}
                    memberNameById={memberNameById}
                    sessionClosedNotice={sessionClosedNotice}
                    notice={panelNotice}
                    boardRef={boardRef}
                    onOpenSession={handleOpenSession}
                    onOpenHome={handleOpenHome}
                    onSelectMember={handleSelectMember}
                  />
                </>
              ) : (
                <div className="flex flex-col gap-3">
                  {commanderFloor && commanderMember === null && (
                    <div
                      className={
                        assignCommanderFocus
                          ? 'mx-auto mt-4 w-full max-w-[332px] rounded-xl ring-2 ring-ring'
                          : 'mx-auto mt-4 w-full max-w-[332px]'
                      }
                    >
                      <TowerVacantCommanderCard
                        floor={commanderFloor.floor}
                        members={view.members}
                        people={people}
                        actions={lockedActions}
                        pendingMemberIds={pendingMemberIds}
                        onAssigned={(memberId) => {
                          setAssignCommanderFocus(false)
                          handleSelectMember(memberId)
                        }}
                      />
                    </div>
                  )}
                  <TowerMemberDirectory
                    floors={view.floors}
                    people={people}
                    hideVacantCommander={commanderFloor !== null && commanderMember === null}
                    onSelectMember={handleSelectMember}
                  />
                </div>
              )}
            </aside>
          </div>
        )}

        <TowerAddMemberDialog
          open={addMemberOpen}
          targetSeat={addTargetSeat}
          candidates={view.candidates}
          members={view.members}
          people={people}
          actions={lockedActions}
          onOpenChange={(next) => {
            setAddMemberOpen(next)
            if (!next) {
              setAddTargetSeat(null)
            }
          }}
          onAdded={(memberId) => {
            if (memberId) {
              handleSelectMember(memberId)
            }
          }}
          onNotice={setPanelNotice}
        />
      </div>
    </DialogContent>
  )
}
