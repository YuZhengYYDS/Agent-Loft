// Plugin-free so the startup migration step can derive ids without loading the catalog store.
import { createHash } from 'node:crypto'
import {
  pluginMarketplaceGitSourceSchema,
  type PluginMarketplaceGitSource
} from '../../../shared/plugins/catalog/plugin-marketplace'
import { LEGACY_PLUGIN_MARKETPLACE_SOURCE_DOMAIN } from '../../../shared/legacy/orca-persisted-names'

function sourceIdUnder(domain: string, source: PluginMarketplaceGitSource): string {
  const parsed = pluginMarketplaceGitSourceSchema.parse(source)
  return createHash('sha256')
    .update(`${domain}${parsed.url}\0${parsed.ref}`)
    .digest('hex')
    .slice(0, 32)
}

export function marketplaceSourceId(source: PluginMarketplaceGitSource): string {
  return sourceIdUnder('agent-loft-plugin-marketplace-source-v1\0', source)
}

/** The id 1.7.x keyed this source by; only the 1.8.0 re-key step reads it. */
export function legacyMarketplaceSourceId(source: PluginMarketplaceGitSource): string {
  return sourceIdUnder(LEGACY_PLUGIN_MARKETPLACE_SOURCE_DOMAIN, source)
}
