import type { PluginMarketplaceGitSource } from './plugin-marketplace'

export const PLUGIN_INSTALL_LINK_MAX_LENGTH = 2048
export const COMMUNITY_MARKETPLACE_GIT_SOURCE: PluginMarketplaceGitSource = {
  kind: 'git',
  url: '',
  ref: 'main'
}

export type PluginInstallLinkCatalog =
  | { kind: 'official' }
  | { kind: 'community'; source: PluginMarketplaceGitSource }
  | { kind: 'url'; source: PluginMarketplaceGitSource }

export type PluginInstallLink = { pluginKey: string; catalog: PluginInstallLinkCatalog }

export function isPluginInstallLinkArgument(_value: string): boolean {
  return false
}

export function pluginInstallLinkFromArguments(_argv: readonly string[]): string | null {
  return null
}

export function parsePluginInstallLink(_value: string): PluginInstallLink | null {
  return null
}
