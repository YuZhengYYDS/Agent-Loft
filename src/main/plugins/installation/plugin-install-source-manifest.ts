import type { PluginInstallSource } from '../../../shared/plugins/installation/plugin-install-lockfile'
import {
  authoringManifestPath,
  legacySourceManifestMessage
} from '../../../shared/project-file-paths'

function installSourceLabel(source: PluginInstallSource): string {
  switch (source.kind) {
    case 'git':
      return source.url
    case 'marketplace':
      return source.plugin.path ? `${source.plugin.url} (${source.plugin.path})` : source.plugin.url
    case 'local-path':
      return source.path
    default:
      return 'This plugin'
  }
}

/** New sources need agent-loft-plugin.json; trusted bundles and installed copies are not re-staged here. */
export async function legacySourceManifestRefusal(
  stagingDir: string,
  source: PluginInstallSource
): Promise<string | null> {
  if (source.kind === 'bundled') {
    return null
  }
  return authoringManifestPath(stagingDir).then(
    () => null,
    () => legacySourceManifestMessage(installSourceLabel(source))
  )
}
