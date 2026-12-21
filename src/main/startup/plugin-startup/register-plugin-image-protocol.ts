import { protocol } from 'electron'
import type { DesktopCore } from '../../core-desktop/desktop-core'
import type { Store } from '../../persistence/loading-store/store'
import type { LoftRuntimeService } from '../../runtime/loft-runtime'
import type { PluginService } from '../../plugins/plugin-service'
import type { PluginImageCache } from '../../plugins/media/plugin-image-cache'
import { PLUGIN_IMAGE_SCHEMES } from '../../../shared/plugins/images/plugin-image-url'
import { agentHookServer } from '../../agent-hooks/server/agent-hook-server'
import { setAgentToolHookTerminalResolver } from '../../agent-hooks/tool-events/agent-tool-call-reader'
import { projectPluginAgentStatusChangedPayload } from '../../plugins/events/plugin-agent-status-event'
import { setPluginHookRunner } from '../../plugins/hooks/plugin-hook-dispatch'
import { setPluginFrameGuestLogSink } from '../../plugins/panels/guest-isolation/plugin-frame-guest-diagnostics'
import {
  bindPluginRuntime,
  createPluginAgentStatusForwarder,
  watchPluginWorkspaceContext
} from '../../plugins/runtime/plugin-runtime-binding'
import { setPluginHostRendererRequest } from '../../plugins/view/plugin-host-renderer-actions'
import { bindPluginDesktopViews } from '../../plugins/view/plugin-view-desktop-binding'
import { mainWindow } from '../../window/app-window-registry'
import { mainProcessState as state } from '../main-process-state'
import { emitPluginWorktreeLifecycle } from '../pty-startup/main-process-pty-startup'
import { bindDesktopPluginNotices } from './desktop-plugin-notices'
import { bindPluginRpcServices } from './main-process-plugin-rpc'
import {
  setPluginInstallServicesForRpc,
  setPluginServiceForRpc,
  setPluginViewForRpc
} from '../../runtime/rpc/methods/plugins/plugin-rpc-slots'
import type { PluginMarketplaceServicesPair } from './lazy-plugin-marketplace-services'

export function registerPluginImageProtocol(
  core: DesktopCore,
  pluginImageCache: PluginImageCache
): () => void {
  let pluginImageHandler: ((request: Request) => Promise<Response>) | null = null
  const handle = async (request: Request): Promise<Response> => {
    if (!pluginImageHandler) {
      const { createPluginImageRequestHandler } =
        await import('../../plugins/media/plugin-image-protocol')
      pluginImageHandler = createPluginImageRequestHandler({
        cache: pluginImageCache,
        loadCatalogImage: async () => null,
        findValidPlugin: (pluginKey) => core.pluginService?.findValidPlugin(pluginKey) ?? null,
        findApprovedPlugin: (pluginKey) =>
          core.pluginService?.findApprovedPlugin(pluginKey, true) ?? null
      })
    }
    return pluginImageHandler(request)
  }
  for (const scheme of PLUGIN_IMAGE_SCHEMES) {
    protocol.handle(scheme, handle)
  }
  return () => {
    for (const scheme of PLUGIN_IMAGE_SCHEMES) {
      protocol.unhandle(scheme)
    }
  }
}

export function bindMainProcessPluginRuntimeAndEvents(input: {
  pluginService: PluginService
  runtime: LoftRuntimeService
  store: Store
  ensureMarketplaceServices: () => Promise<PluginMarketplaceServicesPair>
  registerRollback: (undo: () => void) => void
}): void {
  const { pluginService, runtime, store, ensureMarketplaceServices, registerRollback } = input
  // Bound here, not in the IPC handlers: a headless serve never opens a window to register them.
  registerRollback(() => {
    setPluginHookRunner(null)
    setAgentToolHookTerminalResolver(null)
  })
  const pluginDelegate = bindPluginRuntime(
    pluginService,
    runtime,
    agentHookServer,
    undefined,
    undefined,
    registerRollback
  )
  registerRollback(() => {
    setPluginServiceForRpc(null)
    setPluginInstallServicesForRpc(null)
  })
  bindPluginRpcServices(store, pluginService, ensureMarketplaceServices)
  registerRollback(() => {
    setPluginFrameGuestLogSink(null)
    setPluginHostRendererRequest(null)
    setPluginViewForRpc(null)
  })
  bindPluginDesktopViews(state.isServeMode, pluginService, () => mainWindow())
  // Filter hook/worktree events server-side by each plugin subscription.
  const forwardAgentStatus = createPluginAgentStatusForwarder(pluginDelegate, pluginService)
  registerRollback(
    agentHookServer.subscribeEnrichedStatus((enriched) => {
      forwardAgentStatus(
        () => projectPluginAgentStatusChangedPayload(enriched, store),
        enriched.terminalHandle
      )
    })
  )
  registerRollback(
    watchPluginWorkspaceContext({
      delegate: pluginDelegate,
      events: pluginService,
      onSessionWritten: (listener) => store.onWorkspaceSessionWritten(listener),
      onStateWritten: (listener) => store.onStateWritten(listener)
    })
  )
  registerRollback(runtime.onWorktreeLifecycle(emitPluginWorktreeLifecycle))
  bindDesktopPluginNotices(pluginService, store)
}
