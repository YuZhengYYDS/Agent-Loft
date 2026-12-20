import type { PluginServiceOptions } from '../plugin-service-options'
import { discoverPlugins, getUserPluginsDir, type DiscoveredPlugin } from './plugin-discovery'

/** Discovery as a plugin service sees it: its install tree, its dev folders and those kept from before 1.7.0. */
export function discoverServicePlugins(
  options: Pick<
    PluginServiceOptions,
    'userDataPath' | 'hostVersion' | 'getDevPluginPaths' | 'getLegacyDevPluginPaths'
  >,
  extra: {
    devPluginPaths?: readonly string[]
    requiredPluginKeys?: readonly string[]
    persistLockfileRecovery?: boolean
  } = {}
): Promise<DiscoveredPlugin[]> {
  return discoverPlugins({
    pluginsDir: getUserPluginsDir(options.userDataPath),
    devPluginPaths: extra.devPluginPaths ?? options.getDevPluginPaths(),
    legacyDevPluginPaths: options.getLegacyDevPluginPaths?.() ?? [],
    hostVersion: options.hostVersion,
    requiredPluginKeys: extra.requiredPluginKeys,
    persistLockfileRecovery: extra.persistLockfileRecovery
  })
}
