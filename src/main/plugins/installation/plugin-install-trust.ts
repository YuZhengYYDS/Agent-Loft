import type { PluginInstallSource } from '../../../shared/plugins/installation/plugin-install-lockfile'
import loftBundles from '../bootstrap/loft-bundles.json'
import {
  isOfficialMarketplaceGitSource,
  isOfficialOrganizationGitSource,
  hasOfficialPluginPublisher,
  isReservedPluginIdentity
} from '../../../shared/plugins/catalog/plugin-marketplace'

export function pluginInstallTrustError(
  pluginKey: string,
  source: PluginInstallSource,
  contentHash?: string
): string | null {
  const pin = loftBundles.find((entry) => entry.pluginKey === pluginKey)
  if (pin) {
    return source.kind === 'bundled' &&
      source.bundleId === pluginKey &&
      pin.contentHash === contentHash
      ? null
      : 'Agent Loft requires the exact bundled plugin release'
  }
  if (source.kind === 'bundled') {
    return source.bundleId === pluginKey && hasOfficialPluginPublisher(pluginKey)
      ? null
      : 'bundled plugins must use the official stablyai publisher'
  }
  if (!isReservedPluginIdentity(pluginKey)) {
    return null
  }
  // Why the catalog and not the repository: a direct Git URL or another catalog could point
  // at any stablyai repository, including one never meant to ship.
  return source.kind === 'marketplace' &&
    isOfficialMarketplaceGitSource(source.marketplace.url) &&
    isOfficialOrganizationGitSource(source.plugin.url)
    ? null
    : `${pluginKey} uses a name reserved for official Agent Loft plugins; Agent Loft installs it only from its official catalog`
}
