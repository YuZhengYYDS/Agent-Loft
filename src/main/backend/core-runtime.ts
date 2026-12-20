import type { BackendTerminalIpcHost } from './backend-terminal-ipc-host'
import { getAppEnvironment } from '../../shared/app-lifecycle/app-environment'
import { startLoftdWithHost } from '../loftd/host-lifecycle/loftd-lifecycle'
import { resolveLoftdInstallRoot } from '../loftd/host-runtime/loftd-app-paths'
import { settleLegacyHostFolders } from '../legacy-migration/server-data-root-steps'
import type { LoftdHandle, LoftdOptions } from '../loftd/serve-startup/loftd-start-contract'
import type { AutomationService } from '../automations/automation-service'
import type { AgentHookServer } from '../agent-hooks/server/agent-hook-server'
import type { Store } from '../persistence/loading-store/store'
import type { LoftRuntimeService } from '../runtime/loft-runtime'
import type { StatsCollector } from '../stats/collector'
import { activateBackendServices, type BackendServiceCleanup } from './service-composition'
import { BackendCoreProfileShutdown } from './core-profile-shutdown'

export type BackendExposedCoreServices = {
  stats: StatsCollector
  automations: AutomationService
  getAdditionalCodexHomePaths: () => readonly string[]
}

export type BackendCoreHost = {
  desktopTerminal?: BackendTerminalIpcHost['desktopTerminal']
  userDataPath: string
  supervised: boolean
  options: LoftdOptions
  agentHookEnv?: 'development' | 'production'
  agentHookEndpointNamespace?: string
  installDesktopAgentStatusPublisher?(
    runtime: LoftRuntimeService,
    agentHookServer: AgentHookServer,
    registerCleanup: (cleanup: BackendServiceCleanup) => void
  ): void
  prepareCliLauncher(): Promise<void>
  prepareSecrets(userDataPath: string): Promise<void>
  prepareFirstRunEducation?(store: Store): Promise<void> | void
  runQuitHandlers(): void
  onProgress?(stage: string): void
  exposeRuntime?(
    runtime: LoftRuntimeService,
    store: Store,
    services: BackendExposedCoreServices
  ): void
}

export async function startBackendCore(host: BackendCoreHost): Promise<LoftdHandle> {
  const { userDataPath } = host
  let closeObservability = (): Promise<void> => Promise.resolve()
  const profileShutdown = new BackendCoreProfileShutdown()
  // Before the instance lock: that lock lives in the folder a host server's first start moves.
  settleLegacyHostFolders(userDataPath, () => resolveLoftdInstallRoot())
  const { readiness, instance, stop } = await startLoftdWithHost(
    userDataPath,
    (registerCleanup) =>
      activateBackendServices({
        supervised: host.supervised,
        registerCleanup,
        activate: async (cleanup) => {
          const { activateBackendRuntime } = await import('./core-runtime-activation')
          return activateBackendRuntime(host, cleanup, profileShutdown, (close) => {
            closeObservability = close
          })
        }
      }),
    async () => {
      try {
        host.runQuitHandlers()
      } finally {
        // Close after quit handlers, including failed ones, so their spans reach disk.
        const closing = closeObservability()
        closeObservability = () => Promise.resolve()
        await closing
      }
    },
    profileShutdown.checkpoint
  )
  const version = getAppEnvironment().getVersion()
  return {
    readiness,
    managedStop: { version, runtimeId: readiness.runtimeId, instance },
    stop
  }
}
