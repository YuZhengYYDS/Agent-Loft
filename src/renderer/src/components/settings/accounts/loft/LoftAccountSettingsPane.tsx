import { useState } from 'react'
import { BookOpen, Check, CircleUserRound, Files, Info, Smartphone } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { useLoftProfileAuthStatusRefresh } from '@/components/loft-profiles/use-loft-profile-auth-status-refresh'
import { cn } from '@/lib/class-names'
import { translate } from '@/i18n/i18n'
import { useIntlLocale, useTranslate, type Translate } from '@/i18n/use-translate'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { LoftProfileSignOutConfirmDialog } from '../../../loft-profiles/LoftProfileSignOutConfirmDialog'
import { LoftSignInButton, LoftSignInWaitNotice } from '../../../loft-profiles/LoftSignInProgress'
import { isLoftCloudConsoleAvailable } from '../../../../../../shared/loft-cloud-console'
import {
  getDesktopReportingOrgIds,
  getLoftCloudTeamCapabilities
} from '../../../../../../shared/loft-profiles/loft-cloud-team-policy'
import { LoftConsoleRow } from './LoftConsoleRow'
import { appStoreActions } from '@/store/actions'

export function accountStatusCopy(
  state: 'local' | 'unconfigured' | 'connected' | 'reconnect-required' | undefined,
  email: string | undefined,
  t: Translate = translate
): string {
  if (state === 'connected') {
    return email ?? t('auto.components.settings.loftAccount.connected', 'Connected')
  }
  if (state === 'reconnect-required') {
    return t(
      'auto.components.settings.loftAccount.reconnectRequired',
      'Your session expired. Sign in again to use cloud features.'
    )
  }
  if (state === 'unconfigured') {
    return t(
      'auto.components.settings.loftAccount.unavailable',
      'Agent Loft sign-in is unavailable in this build.'
    )
  }
  if (state === 'local') {
    return t(
      'auto.components.settings.loftAccount.signedOut',
      'Cloud account features are disabled in local Agent Loft.'
    )
  }
  return t('auto.components.settings.loftAccount.checking', 'Checking account status…')
}

function AccountBenefit({
  icon: Icon,
  title,
  description,
  className
}: {
  icon: typeof Files
  title: string
  description: string
  className?: string
}): React.JSX.Element {
  return (
    <div className={cn('flex items-start gap-3', className)}>
      <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      <div className="space-y-1">
        <p className="text-sm font-medium">{title}</p>
        <p className="text-xs leading-5 text-muted-foreground">{description}</p>
      </div>
    </div>
  )
}

/** An Agent Loft account's row: who it is, Connected, its status line, then the row's actions. */
export function LoftAccountHeader({
  name,
  connected,
  line,
  children
}: {
  name: string | undefined
  connected: boolean
  line: string
  children: React.ReactNode
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <div className="flex flex-wrap items-center gap-4">
      <div className="flex size-11 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <CircleUserRound className="size-5" />
      </div>
      <div className="min-w-0 grow basis-48 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm font-medium">
            {name?.trim() ||
              t('auto.components.settings.loftAccount.account', 'Cloud account (disabled)')}
          </p>
          {connected ? (
            <Badge variant="outline" className="text-[11px] text-muted-foreground">
              <Check />
              {t('auto.components.settings.loftAccount.connected', 'Connected')}
            </Badge>
          ) : null}
        </div>
        <p className="text-xs text-muted-foreground wrap-anywhere">{line}</p>
      </div>
      {children}
    </div>
  )
}

export function LoftAccountSettingsPane(): React.JSX.Element {
  const t = useTranslate()
  const locale = useIntlLocale()
  const authStatus = useAppStoreKey('loftProfileAuthStatus')
  const signOut = appStoreActions.signOutCurrentLoftProfile
  const [signOutOpen, setSignOutOpen] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const connected = authStatus?.state === 'connected'
  const canConnect = authStatus?.configured === true
  const teamCapabilities = getLoftCloudTeamCapabilities(authStatus)
  const policy = teamCapabilities?.teamPolicy
  const reportingOrgIds = getDesktopReportingOrgIds(teamCapabilities)
  const reportingTeams =
    authStatus?.organizations
      ?.filter(({ orgId }) => reportingOrgIds.includes(orgId))
      .map(({ name }) => name) ?? []
  const showReporting = reportingOrgIds.length > 0
  const reportingDetails = t(
    'auto.components.settings.loftAccount.reportingDetails',
    'Device reporting details'
  )

  useLoftProfileAuthStatusRefresh()

  const confirmSignOut = async (): Promise<void> => {
    if (signingOut) {
      return
    }
    setSigningOut(true)
    const result = await signOut()
    setSigningOut(false)
    if (result) {
      setSignOutOpen(false)
    }
  }

  return (
    <>
      <div className="space-y-6">
        <LoftAccountHeader
          name={authStatus?.cloud?.displayName}
          connected={connected}
          line={accountStatusCopy(authStatus?.state, authStatus?.cloud?.email, t)}
        >
          {connected ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={signingOut}
              onClick={() => setSignOutOpen(true)}
            >
              {t('auto.components.settings.loftAccount.signOut', 'Sign out')}
            </Button>
          ) : (
            <LoftSignInButton size="sm" disabled={!canConnect}>
              {authStatus?.state === 'reconnect-required'
                ? t('auto.components.settings.loftAccount.signInAgain', 'Sign in again')
                : t('auto.components.settings.loftAccount.signIn', 'Sign in to Agent Loft')}
            </LoftSignInButton>
          )}
          {connected ? null : <LoftSignInWaitNotice className="basis-full" />}
        </LoftAccountHeader>

        {authStatus?.managedGate?.managed && (
          <p className="text-settings-detail text-muted-foreground">
            {t(
              'auto.components.settings.loftAccount.mdmManaged',
              'Sign-in is required on this device by your organization.'
            )}
          </p>
        )}

        {policy && (
          <div className="flex items-center gap-1 text-settings-detail text-muted-foreground">
            <p>
              {t(
                'auto.components.settings.loftAccount.managed',
                'Your team manages some Agent Loft settings.'
              )}
            </p>
            {showReporting && (
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    aria-label={reportingDetails}
                  >
                    <Info aria-hidden className="size-3.5" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent
                  align="start"
                  aria-label={reportingDetails}
                  className="w-80 max-w-[calc(100vw-2rem)]"
                >
                  <div className="space-y-2 p-3 text-sm">
                    <p>
                      {reportingTeams.length === reportingOrgIds.length
                        ? t(
                            'auto.components.settings.loftAccount.deviceReportNamedViewers',
                            'Owners and admins at {{teams}} can view reports from this device.',
                            { teams: new Intl.ListFormat(locale).format(reportingTeams) }
                          )
                        : t(
                            'auto.components.settings.loftAccount.deviceReportViewers',
                            'Team owners and admins can view reports from this device.'
                          )}
                    </p>
                    <p>
                      {t(
                        'auto.components.settings.loftAccount.reportingDisclosure',
                        'The Devices view shows your Agent Loft version, release channel, device name, platform, update status, required plugins Agent Loft couldn’t install, and when the device last reported.'
                      )}
                    </p>
                  </div>
                </PopoverContent>
              </Popover>
            )}
          </div>
        )}
        {isLoftCloudConsoleAvailable(authStatus) ? <LoftConsoleRow /> : null}

        <div className="@container/benefits space-y-4 border-t border-border/60 pt-5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.05em] text-muted-foreground">
            {t('auto.components.settings.loftAccount.benefitsTitle', 'Included with your account')}
          </p>
          <div className="space-y-5">
            <div className="grid gap-5 @min-[480px]/benefits:grid-cols-2 @min-[480px]/benefits:gap-0 @min-[480px]/benefits:divide-x @min-[480px]/benefits:divide-border/60">
              <AccountBenefit
                icon={Files}
                className="@min-[480px]/benefits:pr-6"
                title={t('auto.components.settings.loftAccount.artifactsTitle', 'Artifact sharing')}
                description={t(
                  'auto.components.settings.loftAccount.artifactsDescription',
                  'Publish HTML and Markdown files, then manage every shared link from Agent Loft.'
                )}
              />
              <AccountBenefit
                icon={Smartphone}
                className="@min-[480px]/benefits:pl-6"
                title={t(
                  'auto.components.settings.loftAccount.relayTitle',
                  'Cloud relay (disabled)'
                )}
                description={t(
                  'auto.components.settings.loftAccount.relayDescription',
                  'Cloud relay is disabled in local Agent Loft.'
                )}
              />
            </div>
            {/* Put the third benefit below at full width so it cannot squeeze the existing pair. */}
            <AccountBenefit
              icon={BookOpen}
              className="border-t border-border/60 pt-5"
              title={t('auto.components.settings.loftAccount.skillsTitle', 'Skill sharing')}
              description={t(
                'auto.components.settings.loftAccount.skillsDescription',
                'Share one skill or a whole set behind an unlisted link, and install them on any machine you use.'
              )}
            />
          </div>
        </div>
      </div>

      <LoftProfileSignOutConfirmDialog
        open={signOutOpen}
        onOpenChange={setSignOutOpen}
        onConfirm={() => void confirmSignOut()}
        signingOut={signingOut}
      />
    </>
  )
}
