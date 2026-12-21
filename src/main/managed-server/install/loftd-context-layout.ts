import type { LoftdHostTarget } from './loftd-host-transport'
import type { LoftdRemoteContext } from './loftd-remote-context'

/** Spread into exec targets built from a context so a 1.7.x install is read in its own layout. */
export function loftdContextLayout(
  context: Pick<
    LoftdRemoteContext<LoftdHostTarget>,
    'hostLayout' | 'loftRemoteHome' | 'loftUserDataDir' | 'legacyRemoteHome'
  >
): Partial<
  Pick<LoftdRemoteContext, 'loftRemoteHome' | 'loftUserDataDir' | 'legacyRemoteHome'> & {
    hostLayout: 'legacy'
  }
> {
  const { hostLayout, loftRemoteHome, loftUserDataDir, legacyRemoteHome } = context
  return hostLayout === 'legacy'
    ? { hostLayout, loftRemoteHome, loftUserDataDir }
    : legacyRemoteHome
      ? { legacyRemoteHome }
      : {}
}
