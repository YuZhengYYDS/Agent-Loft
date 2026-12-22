import './tower.css'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AlertCircle, RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DialogContent, DialogDescription } from '@/components/ui/dialog'
import { LoadingSpinner } from '@/components/ui/LoadingSpinner'
import { useTranslate } from '@/i18n/use-translate'
import type { TowerCollabEvent } from '../../../../../shared/tower/tower-collab-contract'
import type { TowerSeatRef } from '../../../../../shared/tower/tower-state-contract'
import type { TowerCommanderBoard, TowerShellProps } from '../tower-view-contract'
import { TowerAddMemberDialog } from './TowerAddMemberDialog'
import { TowerSidePanel } from './TowerSidePanel'
import { TowerTopbar } from './TowerTopbar'
import { TowerViewport, type TowerViewportHandle } from './TowerViewport'
import {
  createBoundedIdSet,
  shouldAnimateCollabEvent,
  TOWER_COLLAB_FEED_LIMIT
} from './tower-collab-runner'
import { findNextMemberByStatus, toTowerSeatIndex } from './tower-navigation'
import { useTowerPreferences } from './tower-preferences'
import { useTowerEnvironment } from './use-tower-environment'
import { useTowerMemberActionLocks } from './use-tower-member-locks'
import { useTowerShellKeyboard } from './use-tower-shell-keyboard'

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
  const { theme, reducedMotion, windowVisible } = useTowerEnvironment()
  const { paused, eventAnimations, setPaused, setEventAnimations } = useTowerPreferences()

  const dialogRootRef = useRef<HTMLDivElement | null>(null)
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
  const animate = !paused && !reducedMotion && windowVisible

  const {
    captureModalOpener,
    restoreModalOpener,
    handleSearchOpenChange,
    focusSelectedMemberSeat,
    handleKeyDown
  } = useTowerShellKeyboard({
    floors: view.floors,
    selectedMember,
    searchOpen,
    addMemberOpen,
    badgeSubDialogOpen,
    dialogRootRef,
    viewportRef,
    setSearchOpen
  })

  const collabEnvRef = useRef({ memberById, animate, eventAnimations })

  useEffect(() => {
    collabEnvRef.current = { memberById, animate, eventAnimations }
  }, [animate, eventAnimations, memberById])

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
        viewportRef.current?.scrollToFloor(target.floor, target.memberId)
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

  const handleSelectEmptySeat = useCallback(
    (floor: number, seatIndex: number | 'commander') => {
      setSessionClosedNotice(false)
      setPanelNotice(null)
      if (seatIndex === 'commander') {
        setSelectedMemberId(null)
        setAssignCommanderFocus(true)
        return
      }
      const seat = toTowerSeatIndex(seatIndex)
      if (seat === null) {
        return
      }
      captureModalOpener({ floor, seatKey: `${floor}-${seat}` })
      setAddTargetSeat({ floor, seat })
      setAddMemberOpen(true)
    },
    [captureModalOpener]
  )

  const handleRequestAddMember = useCallback(() => {
    setSessionClosedNotice(false)
    setPanelNotice(null)
    captureModalOpener()
    setAddTargetSeat(null)
    setAddMemberOpen(true)
  }, [captureModalOpener])

  const handleSelectMemberFromSearch = useCallback(
    (memberId: string) => {
      handleSelectMember(memberId)
      focusSelectedMemberSeat(memberById.get(memberId) ?? null)
    },
    [focusSelectedMemberSeat, handleSelectMember, memberById]
  )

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
      ref={dialogRootRef}
      surface="opaque-panel"
      showCloseButton={false}
      data-office-view=""
      onKeyDown={handleKeyDown}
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
          handleSearchOpenChange(false)
        } else if (addMemberOpen || badgeSubDialogOpen) {
          event.preventDefault()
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
          eventAnimations={eventAnimations}
          reducedMotion={reducedMotion}
          searchOpen={searchOpen}
          searchQuery={searchQuery}
          onSearchOpenChange={handleSearchOpenChange}
          onSearchQueryChange={setSearchQuery}
          onJumpToFloor={handleJumpToFloor}
          onJumpToCommander={handleJumpToCommander}
          onJumpToNextNeedsInput={handleJumpToNextNeedsInput}
          onJumpToNextFailed={handleJumpToNextFailed}
          onSelectMember={handleSelectMemberFromSearch}
          onTogglePaused={() => setPaused(!paused)}
          onToggleEventAnimations={() => setEventAnimations(!eventAnimations)}
          onRequestAddMember={handleRequestAddMember}
        />

        {view.error ? (
          <div
            role="alert"
            data-tower-error={view.error}
            className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 p-8 text-center"
          >
            <AlertCircle aria-hidden="true" className="size-8 text-muted-foreground" />
            <p className="text-sm font-medium text-foreground">
              {view.error === 'unsupported'
                ? t('tower.error.unsupported', 'Pixel Office is not available in this client')
                : t('tower.error.unreadable', 'Could not read office data')}
            </p>
            {view.error === 'unreadable' && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-tower-retry=""
                onClick={() => lockedActions.retry()}
              >
                <RotateCcw className="size-3.5" />
                <span>{t('tower.error.retry', 'Retry')}</span>
              </Button>
            )}
          </div>
        ) : !view.ready ? (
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
              eventAnimations={eventAnimations}
              selectedMemberId={selectedMember?.memberId ?? null}
              onSelectMember={handleSelectMember}
              onSelectEmptySeat={handleSelectEmptySeat}
              onSelectCommanderBoard={handleSelectCommanderBoard}
            />

            <TowerSidePanel
              floors={view.floors}
              members={view.members}
              selectedMember={selectedMember}
              commanderFloor={commanderFloor}
              commanderMember={commanderMember}
              commanderBoard={commanderBoard}
              people={people}
              actions={lockedActions}
              pendingMemberIds={pendingMemberIds}
              liveEvents={liveCollabEvents}
              memberNameById={memberNameById}
              sessionClosedNotice={sessionClosedNotice}
              notice={panelNotice}
              assignCommanderFocus={assignCommanderFocus}
              boardRef={boardRef}
              onShowDirectory={() => {
                setSessionClosedNotice(false)
                setPanelNotice(null)
                setSelectedMemberId(null)
              }}
              onOpenSubDialogChange={setBadgeSubDialogOpen}
              onRemoved={() => setSelectedMemberId(null)}
              onAssignedCommander={(memberId) => {
                setAssignCommanderFocus(false)
                handleSelectMember(memberId)
              }}
              onOpenSession={handleOpenSession}
              onOpenHome={handleOpenHome}
              onSelectMember={handleSelectMember}
            />
          </div>
        )}

        <TowerAddMemberDialog
          open={addMemberOpen}
          targetSeat={addTargetSeat}
          candidates={view.candidates}
          members={view.members}
          botsEnabled={view.botsEnabled}
          people={people}
          actions={lockedActions}
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            restoreModalOpener()
          }}
          onOpenChange={(next) => {
            setAddMemberOpen(next)
            if (!next) {
              setAddTargetSeat(null)
              restoreModalOpener()
            }
          }}
          onAdded={(memberId) => memberId && handleSelectMember(memberId)}
          onNotice={setPanelNotice}
        />
      </div>
    </DialogContent>
  )
}
