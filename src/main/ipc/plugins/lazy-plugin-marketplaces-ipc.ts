import { ipcMain } from 'electron'
import type { IpcHandleRegistrar } from '../lazy-ipc-handle-group'
import type { PluginService } from '../../plugins/plugin-service'
import type { GlobalSettings } from '../../../shared/settings/global-settings-types'
import type { PluginApproveConsent, PluginMarketplaceHandlerServices } from './plugin-marketplaces'

export const PLUGIN_MARKETPLACE_IPC_CHANNELS = [
  'plugins:suggestForFileType',
  'plugins:listMarketplaces',
  'plugins:addMarketplace',
  'plugins:removeMarketplace',
  'plugins:refreshMarketplaces',
  'plugins:listMarketplacePlugins',
  'plugins:previewMarketplacePlugin',
  'plugins:installMarketplacePlugin',
  'plugins:previewMarketplaceUpdate',
  'plugins:getAutoUpdateState',
  'plugins:takeUpdateReviewNotices',
  'plugins:getInstallCounts',
  'plugins:getRollbackVersion',
  'plugins:rollbackMarketplacePlugin'
] as const

export type PluginMarketplaceHandlerServicesSource =
  | PluginMarketplaceHandlerServices
  | (() => Promise<PluginMarketplaceHandlerServices>)

export function registerLazyPluginMarketplaceHandlers(
  _pluginService: PluginService,
  _services: PluginMarketplaceHandlerServicesSource,
  _getSettings: () => GlobalSettings,
  _approveConsent: PluginApproveConsent,
  registrar: IpcHandleRegistrar = ipcMain
): void {
  if (registrar === ipcMain) {
    for (const channel of PLUGIN_MARKETPLACE_IPC_CHANNELS) {
      ipcMain.removeHandler(channel)
    }
  }
  for (const channel of PLUGIN_MARKETPLACE_IPC_CHANNELS) {
    registrar.handle(channel, () => {
      switch (channel) {
        case 'plugins:suggestForFileType':
        case 'plugins:getRollbackVersion':
          return null
        case 'plugins:getAutoUpdateState':
          return { updated: {}, needsReview: {} }
        case 'plugins:getInstallCounts':
          return {}
        case 'plugins:takeUpdateReviewNotices':
        case 'plugins:listMarketplaces':
        case 'plugins:listMarketplacePlugins':
          return []
        default:
          throw new Error('The plugin marketplace is unavailable in Agent Loft.')
      }
    })
  }
}
