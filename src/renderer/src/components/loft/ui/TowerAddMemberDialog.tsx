import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useTranslate } from '@/i18n/use-translate'
import type { PixelPeople } from '@/lib/pixel-people/pixel-people-contract'
import { mascotAvatar } from '../../../../../shared/bot-avatar'
import type { BotLook } from '../../../../../shared/bots/bot-default-look'
import type { Bot } from '../../../../../shared/bot-types'
import type {
  TowerMemberProfile,
  TowerSeatRef
} from '../../../../../shared/tower/tower-state-contract'
import type {
  TowerActions,
  TowerAddCandidate,
  TowerBotCandidate,
  TowerMemberView,
  TowerSessionCandidate
} from '../tower-view-contract'
import {
  sessionCandidateCompositeKey,
  TowerBotCandidateList,
  TowerSessionCandidateList
} from './TowerAddCandidateLists'
import { TowerAddSessionForm } from './TowerAddSessionForm'
import { runWithFinally, towerActionErrorMessage } from './tower-presentation'

type AddMemberTab = 'bots' | 'sessions' | 'new'

function isAddMemberTab(value: string): value is AddMemberTab {
  return value === 'bots' || value === 'sessions' || value === 'new'
}

const LazyNewBotDialog = lazy(() =>
  import('@/components/bots/NewBotDialog').then((mod) => ({ default: mod.NewBotDialog }))
)

export type TowerAddMemberDialogProps = {
  open: boolean
  targetSeat: TowerSeatRef | null
  candidates: readonly TowerAddCandidate[]
  members: readonly TowerMemberView[]
  /** False when the Bots feature is turned off; undefined defaults to true. */
  botsEnabled?: boolean
  people: PixelPeople
  actions: Pick<TowerActions, 'addBot' | 'addSession' | 'moveSeat'>
  onOpenChange: (open: boolean) => void
  onAdded: (memberId: string | null) => void
  onNotice?: (message: string) => void
  onCloseAutoFocus?: (event: Event) => void
}

type PickedSessionRef = {
  hostId: string
  sessionKey: string
  worktreeId: string
  workspace: string
}

export function TowerAddMemberDialog({
  open,
  targetSeat,
  candidates,
  members,
  botsEnabled = true,
  people,
  actions,
  onOpenChange,
  onAdded,
  onNotice,
  onCloseAutoFocus
}: TowerAddMemberDialogProps): React.JSX.Element {
  const t = useTranslate()
  const [tab, setTab] = useState<AddMemberTab>('bots')
  const [pickedSession, setPickedSession] = useState<PickedSessionRef | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [newBotOpen, setNewBotOpen] = useState(false)
  const handledCreatedBotIds = useRef(new Set<string>())
  const membersRef = useRef(members)

  useEffect(() => {
    membersRef.current = members
  }, [members])

  const botCandidates = useMemo(
    () => candidates.filter((item): item is TowerBotCandidate => item.kind === 'bot'),
    [candidates]
  )
  const sessionCandidates = useMemo(
    () => candidates.filter((item): item is TowerSessionCandidate => item.kind === 'session'),
    [candidates]
  )
  const takenSessionLooks = useMemo<readonly BotLook[]>(
    () => [
      ...members.map((member) => ({ avatar: mascotAvatar(member.person.mascotId) })),
      ...botCandidates.map((bot) => ({ avatar: bot.avatar.avatar }))
    ],
    [botCandidates, members]
  )
  // Match by session identity (hostId + sessionKey) without overwriting the originally picked worktreeId.
  const selectedSession = useMemo(() => {
    if (!pickedSession) {
      return null
    }
    const pickedKey = sessionCandidateCompositeKey(pickedSession)
    return (
      sessionCandidates.find((item) => sessionCandidateCompositeKey(item) === pickedKey) ?? null
    )
  }, [sessionCandidates, pickedSession])
  const staleNotice =
    pickedSession !== null && selectedSession === null
      ? t(
          'tower.addMember.candidateGone',
          'That session was already added or closed. Choose another one.'
        )
      : null

  const resetAndClose = (): void => {
    if (busy) {
      return
    }
    setError(null)
    setPickedSession(null)
    setNewBotOpen(false)
    onOpenChange(false)
  }

  const handleAddBot = async (candidate: TowerBotCandidate): Promise<void> => {
    if (busy) {
      return
    }
    setBusy(true)
    setError(null)
    await runWithFinally(
      async () => {
        try {
          const result = await actions.addBot(
            { hostId: candidate.hostId, botId: candidate.botId },
            targetSeat ?? undefined
          )
          if (result.ok) {
            onAdded(result.memberId)
            setPickedSession(null)
            onOpenChange(false)
          } else {
            setError(towerActionErrorMessage(result.reason, result.message, t))
          }
        } catch {
          setError(towerActionErrorMessage('failed', null, t))
        }
      },
      () => setBusy(false)
    )
  }

  const handleAddSession = async (
    profile: TowerMemberProfile,
    role: string | null
  ): Promise<void> => {
    if (!pickedSession || !selectedSession || busy) {
      return
    }
    setBusy(true)
    setError(null)
    await runWithFinally(
      async () => {
        try {
          const result = await actions.addSession(
            {
              hostId: pickedSession.hostId,
              sessionKey: pickedSession.sessionKey,
              worktreeId: pickedSession.worktreeId
            },
            profile,
            role,
            targetSeat ?? undefined
          )
          if (result.ok) {
            onAdded(result.memberId)
            setPickedSession(null)
            onOpenChange(false)
          } else if (result.reason === 'gone') {
            setError(
              result.message ??
                t(
                  'tower.addMember.sessionGoneReselect',
                  'That session is no longer available in the selected workspace. Please go back and choose it again.'
                )
            )
          } else {
            setError(towerActionErrorMessage(result.reason, result.message, t))
          }
        } catch {
          setError(towerActionErrorMessage('failed', null, t))
        }
      },
      () => setBusy(false)
    )
  }

  const handleCreatedBot = async (bot: Bot): Promise<void> => {
    const key = `${bot.hostId}:${bot.id}`
    if (handledCreatedBotIds.current.has(key)) {
      return
    }
    handledCreatedBotIds.current.add(key)
    setBusy(true)
    await runWithFinally(
      async () => {
        const added = await actions.addBot(
          { hostId: bot.hostId, botId: bot.id },
          targetSeat ?? undefined
        )
        if (added.ok && added.memberId && targetSeat) {
          const current = membersRef.current.find((entry) => entry.memberId === added.memberId)
          const needsMove =
            !current || current.floor !== targetSeat.floor || current.seat !== targetSeat.seat
          if (needsMove) {
            const moved = await actions.moveSeat(added.memberId, targetSeat)
            if (!moved.ok && moved.reason === 'seat-taken') {
              onNotice?.(
                t(
                  'tower.addMember.createdSeatTaken',
                  '{{name}} joined the office, but {{floor}}F · Desk {{seat}} was already taken.',
                  { name: bot.name, floor: targetSeat.floor, seat: targetSeat.seat + 1 }
                )
              )
            }
          }
        }
        if (added.ok) {
          onAdded(added.memberId)
        }
      },
      () => {
        setBusy(false)
        onOpenChange(false)
      }
    )
  }

  const botsDisabledNotice = (
    <p
      role="status"
      data-tower-bots-disabled=""
      className="rounded-lg border border-border bg-muted/40 px-3 py-6 text-center text-xs text-muted-foreground"
    >
      {t('tower.addMember.botsDisabled', 'Bots feature is disabled')}
    </p>
  )

  return (
    <>
      <Dialog open={open && !newBotOpen} onOpenChange={(next) => !next && resetAndClose()}>
        <DialogContent
          size="list"
          busy={busy}
          data-tower-add-member-dialog=""
          className="flex max-h-[calc(100%-1.5rem)] flex-col overflow-hidden"
          onCloseAutoFocus={onCloseAutoFocus}
        >
          <DialogHeader className="shrink-0">
            <DialogTitle>{t('tower.addMember.title', 'Add member to office')}</DialogTitle>
            <DialogDescription>
              {targetSeat
                ? t('tower.addMember.targetSeatDesc', 'Placing into {{floor}}F · Desk {{seat}}.', {
                    floor: targetSeat.floor,
                    seat: targetSeat.seat + 1
                  })
                : t(
                    'tower.addMember.autoSeatDesc',
                    'New members fill the lowest open desk and expand the tower automatically.'
                  )}
            </DialogDescription>
          </DialogHeader>

          <Tabs
            value={tab}
            onValueChange={(value) => {
              if (isAddMemberTab(value)) {
                setTab(value)
              }
              setError(null)
              setPickedSession(null)
            }}
            className="flex min-h-0 flex-1 flex-col"
          >
            <TabsList className="w-full shrink-0">
              <TabsTrigger value="bots">
                {t('tower.addMember.tabBots', 'Existing bots')}
              </TabsTrigger>
              <TabsTrigger value="sessions">
                {t('tower.addMember.tabSessions', 'Existing sessions')}
              </TabsTrigger>
              <TabsTrigger value="new">{t('tower.addMember.tabNew', 'Create new')}</TabsTrigger>
            </TabsList>

            <TabsContent value="bots" className="mt-2 flex min-h-0 flex-1 flex-col">
              {botsEnabled ? (
                <TowerBotCandidateList
                  candidates={botCandidates}
                  busy={busy}
                  error={error}
                  onAddBot={(bot) => void handleAddBot(bot)}
                />
              ) : (
                botsDisabledNotice
              )}
            </TabsContent>

            <TabsContent value="sessions" className="mt-2 flex min-h-0 flex-1 flex-col">
              <div className="flex min-h-0 flex-1 flex-col gap-2">
                {staleNotice && (
                  <p
                    role="status"
                    className="shrink-0 rounded-md border border-border bg-muted/50 px-2.5 py-1.5 text-xs text-muted-foreground"
                  >
                    {staleNotice}
                  </p>
                )}
                {selectedSession && pickedSession ? (
                  <TowerAddSessionForm
                    key={sessionCandidateCompositeKey(selectedSession)}
                    candidate={selectedSession}
                    pickedWorktreeId={pickedSession.worktreeId}
                    pickedWorkspace={pickedSession.workspace}
                    takenLooks={takenSessionLooks}
                    people={people}
                    busy={busy}
                    error={error}
                    onBack={() => {
                      setError(null)
                      setPickedSession(null)
                    }}
                    onCancel={resetAndClose}
                    onSubmit={handleAddSession}
                  />
                ) : (
                  <TowerSessionCandidateList
                    candidates={sessionCandidates}
                    busy={busy}
                    onSelect={(session) => {
                      setError(null)
                      setPickedSession({
                        hostId: session.hostId,
                        sessionKey: session.sessionKey,
                        worktreeId: session.worktreeId,
                        workspace: session.workspace
                      })
                    }}
                  />
                )}
              </div>
            </TabsContent>

            <TabsContent value="new" className="mt-2 flex min-h-0 flex-1 flex-col">
              <div className="scrollbar-sleek min-h-0 flex-1 overflow-y-auto">
                {botsEnabled ? (
                  <div className="space-y-3">
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      {t(
                        'tower.addMember.createNewDesc',
                        'Create a new Agent Loft bot using the standard setup flow. It will automatically join the pixel office once created.'
                      )}
                    </p>
                    <div className="flex justify-start">
                      <Button type="button" disabled={busy} onClick={() => setNewBotOpen(true)}>
                        <Plus className="size-4" />
                        <span>{t('tower.addMember.launchNewBot', 'Create new agent')}</span>
                      </Button>
                    </div>
                  </div>
                ) : (
                  botsDisabledNotice
                )}
              </div>
            </TabsContent>
          </Tabs>

          {!(tab === 'sessions' && selectedSession) && (
            <DialogFooter className="shrink-0">
              <Button type="button" variant="ghost" disabled={busy} onClick={resetAndClose}>
                {t('tower.actions.cancel', 'Cancel')}
              </Button>
            </DialogFooter>
          )}
        </DialogContent>
      </Dialog>

      {botsEnabled && newBotOpen && (
        <Suspense fallback={null}>
          <LazyNewBotDialog
            open={newBotOpen}
            onOpenChange={(nextOpen, made) => {
              if (!nextOpen) {
                setNewBotOpen(false)
                if (made) {
                  void handleCreatedBot(made)
                }
              }
            }}
            onCreated={(bot) => {
              void handleCreatedBot(bot)
            }}
          />
        </Suspense>
      )}
    </>
  )
}
