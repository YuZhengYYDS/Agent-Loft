import type {
  PluginLockEntry,
  PluginLockfile
} from '../../../shared/plugins/installation/plugin-install-lockfile'
import {
  isOfficialMarketplaceGitSource,
  isOfficialOrganizationGitSource
} from '../../../shared/plugins/catalog/plugin-marketplace'
import { readPluginLockfile } from '../installation/plugin-install-lockfile-store'
import { isRequiredTeamPluginInstall } from '../installation/plugin-team-install-policy'

type LockAnnotatableValidPlugin = {
  pluginKey: string
  contentHash: string | null
  isDev: boolean
  manifest: { version: string }
  official?: boolean
  teamPolicyInstall?: Pick<PluginLockEntry, 'pluginKey' | 'version' | 'source'>
}

type LockAnnotatableInvalidPlugin = {
  pluginKey?: string
  contentHash?: string
  error: string
  isDev: boolean
}

export function isOfficialPluginLockEntry(
  lockEntry: PluginLockEntry | undefined,
  bundled: boolean
): boolean {
  return (
    bundled ||
    (lockEntry?.source.kind === 'marketplace' &&
      isOfficialMarketplaceGitSource(lockEntry.source.marketplace.url) &&
      isOfficialOrganizationGitSource(lockEntry.source.plugin.url))
  )
}

/** Resolves lock provenance for an invalid non-dev plugin: removal protection follows the lockfile,
 *  while verified source/official trust requires the active pointer hash to match the lockfile. */
export function resolveInvalidPluginLock(
  lock: PluginLockfile,
  plugin: LockAnnotatableInvalidPlugin
): {
  lockEntry: PluginLockEntry | undefined
  bundled: boolean
  official: boolean
  requiredByTeam: boolean
} {
  const candidate = !plugin.isDev && plugin.pluginKey ? lock.plugins[plugin.pluginKey] : undefined
  const lockEntry =
    candidate && plugin.contentHash !== undefined && candidate.contentHash === plugin.contentHash
      ? candidate
      : undefined
  const bundled = candidate?.source.kind === 'bundled'
  const official = isOfficialPluginLockEntry(lockEntry, lockEntry?.source.kind === 'bundled')
  return { lockEntry, bundled, official, requiredByTeam: isRequiredTeamPluginInstall(candidate) }
}

/** Attaches host-verified official and team-policy metadata to discovered installed plugins. */
export async function annotateInstalledPluginLockMetadata(
  discovered: readonly (LockAnnotatableValidPlugin | LockAnnotatableInvalidPlugin)[],
  pluginsDir: string,
  requiredKeys: ReadonlySet<string>,
  persistRecovery: boolean | undefined
): Promise<void> {
  const lock = await readPluginLockfile(pluginsDir, {
    persistRecovery: requiredKeys.size > 0 ? persistRecovery : false
  })
  for (const plugin of discovered) {
    if ('error' in plugin) {
      continue
    }
    const entry = lock.plugins[plugin.pluginKey]
    const matching =
      !plugin.isDev && plugin.contentHash !== null && entry?.contentHash === plugin.contentHash
        ? entry
        : undefined
    plugin.official = isOfficialPluginLockEntry(matching, matching?.source.kind === 'bundled')
    if (
      requiredKeys.has(plugin.pluginKey) &&
      matching &&
      matching.version === plugin.manifest.version
    ) {
      plugin.teamPolicyInstall = matching
    }
  }
}
