import type { OauthLoopbackOutcome } from '../../shared/oauth-loopback-ipc'
import { translateMain } from '../i18n/main-i18n'
import { loftCallbackOutcome } from '../loft-profiles/cloud-auth/profile-cloud-callback-page'

export const oauthLoopbackOutcomeHtml = ({ ok, heading, line }: OauthLoopbackOutcome): string =>
  loftCallbackOutcome({
    ok,
    heading:
      heading ??
      (ok
        ? translateMain('bots.toolApp.signedIn', 'Signed in')
        : translateMain('auth.callback.couldNotSignIn', 'Couldn’t sign in')),
    line:
      line ??
      (ok
        ? translateMain(
            'auth.callback.closeTabReturnLoft',
            'You can close this tab and return to Agent Loft.'
          )
        : translateMain('auth.callback.returnAndTryAgain', 'Return to Agent Loft and try again.'))
  })

export const oauthLoopbackHoldPendingHtml = (): string =>
  loftCallbackOutcome({
    ok: null,
    heading: translateMain('auth.callback.finishingInLoft', 'Finishing in Agent Loft'),
    line: translateMain(
      'auth.callback.checkInLoft',
      'Return to Agent Loft to check whether sign-in completed.'
    )
  })

export const oauthLoopbackStrayMessage = (): string =>
  translateMain('auth.callback.nothingToFinish', 'Nothing to finish here. Return to Agent Loft.')
