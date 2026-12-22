import { ChevronLeft } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import type { PixelPeople } from '@/lib/pixel-people/pixel-people-contract'
import type { TowerCollabEvent } from '../../../../../shared/tower/tower-collab-contract'
import type {
  TowerActions,
  TowerCommanderBoard,
  TowerFloorView,
  TowerMemberView
} from '../tower-view-contract'
import { TowerEmployeeBadge } from './TowerEmployeeBadge'
import { TowerMemberDetails } from './TowerMemberDetails'
import { TowerMemberDirectory } from './TowerMemberDirectory'
import { TowerVacantCommanderCard } from './TowerVacantCommanderCard'

export type TowerSidePanelProps = {
  floors: readonly TowerFloorView[]
  members: readonly TowerMemberView[]
  selectedMember: TowerMemberView | null
  commanderFloor: TowerFloorView | null
  commanderMember: TowerMemberView | null
  commanderBoard: TowerCommanderBoard | null
  people: PixelPeople
  actions: TowerActions
  pendingMemberIds: ReadonlySet<string>
  liveEvents: readonly TowerCollabEvent[]
  memberNameById: ReadonlyMap<string, string>
  sessionClosedNotice: boolean
  notice: string | null
  assignCommanderFocus: boolean
  boardRef: React.RefObject<HTMLElement | null>
  onShowDirectory: () => void
  onOpenSubDialogChange: (open: boolean) => void
  onRemoved: () => void
  onAssignedCommander: (memberId: string) => void
  onOpenSession: (sessionId: string) => void
  onOpenHome: (memberId: string) => void
  onSelectMember: (memberId: string) => void
}

export function TowerSidePanel({
  floors,
  members,
  selectedMember,
  commanderFloor,
  commanderMember,
  commanderBoard,
  people,
  actions,
  pendingMemberIds,
  liveEvents,
  memberNameById,
  sessionClosedNotice,
  notice,
  assignCommanderFocus,
  boardRef,
  onShowDirectory,
  onOpenSubDialogChange,
  onRemoved,
  onAssignedCommander,
  onOpenSession,
  onOpenHome,
  onSelectMember
}: TowerSidePanelProps): React.JSX.Element {
  const t = useTranslate()
  return (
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
                  onClick={onShowDirectory}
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
            floors={floors}
            people={people}
            actions={actions}
            actionBusy={pendingMemberIds.has(selectedMember.memberId)}
            onOpenSubDialogChange={onOpenSubDialogChange}
            onRemoved={onRemoved}
          />
          <TowerMemberDetails
            member={selectedMember}
            members={members}
            commanderBoard={commanderBoard}
            liveEvents={liveEvents}
            memberNameById={memberNameById}
            sessionClosedNotice={sessionClosedNotice}
            notice={notice}
            boardRef={boardRef}
            onOpenSession={onOpenSession}
            onOpenHome={onOpenHome}
            onSelectMember={onSelectMember}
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
                members={members}
                people={people}
                actions={actions}
                pendingMemberIds={pendingMemberIds}
                onAssigned={onAssignedCommander}
              />
            </div>
          )}
          <TowerMemberDirectory
            floors={floors}
            people={people}
            hideVacantCommander={commanderFloor !== null && commanderMember === null}
            onSelectMember={onSelectMember}
          />
        </div>
      )}
    </aside>
  )
}
