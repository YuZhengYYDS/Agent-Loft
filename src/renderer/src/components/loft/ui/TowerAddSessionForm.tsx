import { useState } from 'react'
import { ArrowLeft, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useTranslate } from '@/i18n/use-translate'
import type { PixelPeople } from '@/lib/pixel-people/pixel-people-contract'
import { PICKABLE_BOT_MASCOT_IDS, type BotMascotId } from '../../../../../shared/bot-avatar'
import type { TowerMemberProfile } from '../../../../../shared/tower/tower-state-contract'
import type { TowerSessionCandidate } from '../tower-view-contract'
import { computeIntegerPortraitMetrics } from './tower-ui-helpers'
import { useTowerDevicePixelRatio } from './use-tower-dpr'

const PICKER_PX = 36

export type TowerAddSessionFormProps = {
  candidate: TowerSessionCandidate
  pickedWorktreeId: string
  pickedWorkspace: string
  people: PixelPeople
  busy: boolean
  error: string | null
  onBack: () => void
  onCancel: () => void
  onSubmit: (profile: TowerMemberProfile, role: string | null) => Promise<void>
}

export function TowerAddSessionForm({
  candidate,
  pickedWorktreeId,
  pickedWorkspace,
  people,
  busy,
  error,
  onBack,
  onCancel,
  onSubmit
}: TowerAddSessionFormProps): React.JSX.Element {
  const t = useTranslate()
  const [name, setName] = useState(candidate.title || candidate.agentLabel)
  const [role, setRole] = useState('')
  const [mascotId, setMascotId] = useState<BotMascotId>(PICKABLE_BOT_MASCOT_IDS[0] ?? 'A1')
  const [submitted, setSubmitted] = useState(false)

  const trimmedName = name.trim()
  const nameInvalid = submitted && !trimmedName
  const dpr = useTowerDevicePixelRatio()
  const { scale, cssSize } = computeIntegerPortraitMetrics(
    people.portraitSize('portrait'),
    PICKER_PX,
    dpr
  )

  return (
    <form
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault()
        setSubmitted(true)
        if (!trimmedName || busy) {
          return
        }
        void onSubmit(
          {
            name: trimmedName,
            avatar: `mascot:${mascotId}`,
            avatarColor: null,
            avatarOutfit: null
          },
          role.trim() || null
        )
      }}
    >
      <div className="flex items-center gap-2">
        <Button
          type="button"
          size="icon-xs"
          variant="ghost"
          disabled={busy}
          aria-label={t('tower.addMember.backToSessions', 'Back to sessions')}
          onClick={onBack}
        >
          <ArrowLeft className="size-3.5" />
        </Button>
        <div className="min-w-0">
          <div className="truncate text-xs font-semibold text-foreground">{candidate.title}</div>
          {candidate.worktreeId === pickedWorktreeId ? (
            <div className="truncate font-mono text-2xs text-muted-foreground">
              {pickedWorkspace} · {candidate.agentLabel}
              {candidate.model ? ` · ${candidate.model}` : ''}
            </div>
          ) : (
            <>
              <div className="truncate font-mono text-2xs text-muted-foreground">
                {t('tower.addMember.selectedWorkspace', 'Selected: {{workspace}}', {
                  workspace: pickedWorkspace
                })}{' '}
                · {candidate.agentLabel}
                {candidate.model ? ` · ${candidate.model}` : ''}
              </div>
              <div className="truncate font-mono text-3xs text-muted-foreground/80">
                {t('tower.addMember.liveListWorkspace', 'Live list: {{workspace}}', {
                  workspace: candidate.workspace
                })}
              </div>
            </>
          )}
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="tower-session-member-name">{t('tower.addMember.nameLabel', 'Name')}</Label>
        <Input
          id="tower-session-member-name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          aria-invalid={nameInvalid || undefined}
          placeholder={t('tower.addMember.namePlaceholder', 'Member display name')}
          disabled={busy}
          autoFocus
        />
        {nameInvalid && (
          <p role="alert" className="text-xs text-destructive">
            {t('tower.addMember.nameRequired', 'Enter a display name.')}
          </p>
        )}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="tower-session-member-role">
          {t('tower.addMember.roleLabel', 'Role (optional)')}
        </Label>
        <Input
          id="tower-session-member-role"
          value={role}
          onChange={(event) => setRole(event.target.value)}
          placeholder={t('tower.badgeMenu.rolePlaceholder', 'e.g. Frontend Engineer')}
          disabled={busy}
        />
      </div>

      <div className="space-y-1.5">
        <Label>{t('tower.addMember.avatarLabel', 'Pixel avatar')}</Label>
        <div className="grid max-h-36 grid-cols-[repeat(auto-fill,44px)] justify-center gap-1.5 overflow-y-auto rounded-lg border border-border p-1.5 scrollbar-sleek">
          {PICKABLE_BOT_MASCOT_IDS.map((id) => {
            const src = people.portraitUrl({ mascotId: id, outfit: null }, 'portrait', scale)
            const active = mascotId === id
            return (
              <button
                key={id}
                type="button"
                disabled={busy}
                aria-pressed={active}
                onClick={() => setMascotId(id)}
                className={
                  active
                    ? 'flex items-center justify-center rounded-md border-2 border-ring bg-accent p-1 focus-visible:outline-none'
                    : 'flex items-center justify-center rounded-md border border-transparent p-1 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none'
                }
              >
                <img
                  src={src}
                  alt={id}
                  width={cssSize}
                  height={cssSize}
                  draggable={false}
                  className="tower-pixelated block"
                  style={{ width: cssSize, height: cssSize }}
                />
              </button>
            )
          })}
        </div>
      </div>

      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}

      <div className="flex justify-end gap-2 pt-1">
        <Button type="button" variant="ghost" disabled={busy} onClick={onCancel}>
          {t('tower.actions.cancel', 'Cancel')}
        </Button>
        <Button type="submit" disabled={busy}>
          {busy ? <Loader2 className="size-3.5 animate-spin" /> : null}
          <span>{t('tower.addMember.seatSessionButton', 'Add to office')}</span>
        </Button>
      </div>
    </form>
  )
}
