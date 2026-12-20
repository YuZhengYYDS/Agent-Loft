import type { BackendCoreHost } from './core-runtime'
import type { LoftdHandle } from '../loftd/serve-startup/loftd-start-contract'
import type { BackendCoreProfileShutdown } from './core-profile-shutdown'
import { prepareBackendDaemon } from './core-daemon-startup'
import { prepareWorktreeRemovalsForStore } from '../workspaces/removal/worktree-removal-records-load'
import { worktreeRemovalLifetime } from '../workspaces/removal/worktree-removal-lifetime'
import { getAppEnvironment } from '../../shared/app-lifecycle/app-environment'
import {
  describeLoftdBindExposure,
  resolveLoftdBindHost
} from '../../shared/remote-runtime/loftd-lifecycle/loftd-bind-address'
import {
  startLoftdAgentSessionRecordStoreOpen,
  stopLoftdStructuredAgentSessions
} from '../loftd/host-lifecycle/loftd-lifecycle'
import type { BackendServiceCleanup } from './service-composition'
import { closeRemoteServerUpdater } from '../runtime/hosts/management/remote-server-updater'
import { bindLoftdStopTerminalAdmission } from '../loftd/host-lifecycle/managed-stop/loftd-stop-terminal-admission'
import { beginLoftdIdleExit } from '../loftd/host-lifecycle/idle-exit/loftd-managed-idle-exit-host'
import {
  loftdSchedulersKeepHostBusy,
  startLoftdSchedulers
} from '../loftd/host-runtime/loftd-schedulers'
import {
  changedAiVaultSearchSettings,
  type AiVaultSearchSettings
} from '../../shared/ai-vault/search/ai-vault-search-settings'
import { adoptWslHostLoginEnvironmentLogged } from '../loftd/host-runtime/loftd-wsl-host-login-environment'
import { createLoftdStartupTimingForHost } from '../loftd/diagnostics/loftd-startup-timing'
import { restoreLoftdTerminalAuthority } from '../loftd/host-runtime/loftd-restored-terminal-authority'
import { installLoftdFeatureReadiness } from '../runtime/rpc/startup/loftd-readiness'
import { isAgentStatusHooksEnabled } from '../../shared/agent-hook-listener/configuration/agent-status-hooks-setting'
import {
  commitLoftdCandidateWithHealth,
  loftdCandidateUncommitted
} from '../loftd/host-lifecycle/loftd-supervisor-channel'
import { installLoftdConnectorHost } from '../loftd/loftd-loft-account'
import {
  attachLoftdRuntimeServices,
  installLoftdDaemonProviderRelayRoute,
  maintainLoftdOrchestrationDbAtQuit,
  publishLoftdRuntimeGraph,
  registerLoftdRuntimeShutdownSteps,
  repairLoftdDuplicatePtyPanes,
  startLoftdHostSearchAndModels,
  startLoftdManagedRuntimeReleases
} from '../loftd/host-runtime/loftd-runtime-attachments'

export async function activateBackendRuntime(
  host: BackendCoreHost,
  registerCleanup: (cleanup: BackendServiceCleanup) => void,
  profileShutdown: BackendCoreProfileShutdown,
  setObservabilityCleanup: (close: () => Promise<void>) => void
): Promise<Pick<LoftdHandle, 'readiness'>> {
  const { time: timed, report } = createLoftdStartupTimingForHost(host.onProgress)
  // Overlap login-shell probing with imports and store startup.
  const loginEnvironment = adoptWslHostLoginEnvironmentLogged()
  const { ready: daemonStartup } = await prepareBackendDaemon(
    loginEnvironment,
    timed,
    registerCleanup
  )
  const { attachSharedRuntimeHostPorts, bindSharedRuntimeAgentHooks, createSharedLoftRuntime } =
    await import('./shared-runtime-construction')
  const { createLoftdRuntimeRpcServer } = await import('../loftd/host-runtime/loftd-runtime-rpc')
  const { registerHeadlessPtyRuntime } = await import('../ipc/pty/register-headless-runtime')
  const { getLocalPtyProvider } = await import('../ipc/pty/provider/registry')
  const { installLoftdObservability } = await import('../loftd/diagnostics/loftd-observability')
  setObservabilityCleanup(installLoftdObservability())
  const { ServeReadinessPublisher } = await import('../server/serve-readiness')
  const { servePublishMode } = await import('../server/serve-pairing-readiness')
  const { buildLoftdServeReadiness } = await import('../loftd/serve-startup/loftd-serve-readiness')
  const { createLoftdProfileStateStartup } =
    await import('../loftd/profile-state/loftd-profile-state-startup')
  const { daemonOwnsFreshPersistentPtys, getDaemonProvider } =
    await import('../daemon/providers/lifecycle/daemon-provider-state')
  const { resolveDaemonSessionScrollbackRows } =
    await import('../daemon/sessions/daemon-session-scrollback-window')
  const { collectLoftdHealth } = await import('../loftd/diagnostics/loftd-health')
  const { agentHookServer } = await import('../agent-hooks/server/agent-hook-server')
  await import('../agent-hooks/installation/managed-agent-hook-controls')
  const { installHookStatusSessionTabsRepublish } =
    await import('../agent-hooks/runtime/hook-status-session-tabs-republish')
  const { startLoftdAgentHookServer, startLoftdManagedAgentHooks, stopLoftdAgentListeners } =
    await import('../loftd/host-runtime/loftd-managed-agent-hooks')
  const { AgentStatusObservedPaneIdentities, AgentStatusObservedPaneIdentityCapture } =
    await import('../runtime/terminal/identity/agent-status-observed-pane-identity')

  const { disposeWatcherProcessAndWait } =
    await import('../ipc/filesystem/watcher-process/parcel-watcher-process')

  let uninstallHookStatusRepublish = (): void => {}
  let uninstallObservedStatusIdentity = (): void => {}
  // Cleanups run in reverse: RPC, then recovery and watchers, then the final flush; the daemon
  // disconnect, registered above, runs last.
  // Registered first so it runs after every consumer of the orchestration database has stopped: a reclaim
  // commit while one still reads would rebuild its history caches on this thread.
  let returnFreePagesAtStop: (() => Promise<void>) | undefined
  registerCleanup(({ failed }) => (failed ? undefined : returnFreePagesAtStop?.()))
  registerCleanup(() => stopLoftdAgentListeners(agentHookServer))
  registerCleanup(() => uninstallHookStatusRepublish())
  registerCleanup(() => uninstallObservedStatusIdentity())
  registerCleanup(profileShutdown.finalize)
  registerCleanup(stopLoftdStructuredAgentSessions)
  registerCleanup(() => disposeWatcherProcessAndWait())
  // An update's download, staging and collection must not outlive the host that started them.
  registerCleanup(closeRemoteServerUpdater)

  const runtimeUserDataPath = getAppEnvironment().getPath('userData')
  const { startEventLoopDelayProbe } = await import('../diagnostics/event-loop-delay-probe')
  startEventLoopDelayProbe('orcad', runtimeUserDataPath)
  await timed('cli-launcher', () => host.prepareCliLauncher()).catch((error: unknown) => {
    console.warn('[orcad] Could not prepare the profile CLI launcher', error)
  })
  const idleExitStartup = beginLoftdIdleExit(runtimeUserDataPath)
  const { applyLoftdSessionScannerIdleTimeout } =
    await import('../loftd/host-runtime/loftd-session-scanner-idle')
  await applyLoftdSessionScannerIdleTimeout()
  // Initialize sealing before Store load unseals protected settings.
  await timed('secret-store', () => host.prepareSecrets(runtimeUserDataPath))
  const { store: profileStore, authority: profileStateAuthority } = await timed('profile', () =>
    createLoftdProfileStateStartup(runtimeUserDataPath)
  )
  profileShutdown.store = profileStore
  await host.prepareFirstRunEducation?.(profileStore)
  installLoftdDaemonProviderRelayRoute(daemonStartup, profileStore)
  const { installLoftdUsageService } = await import('../loftd/host-runtime/loftd-usage-service')
  const usageClients = installLoftdUsageService(profileStore, runtimeUserDataPath, registerCleanup)
  registerCleanup(() => worktreeRemovalLifetime.close())
  await timed('worktree-removals', () => prepareWorktreeRemovalsForStore(profileStore))
  const observedPaneIdentities = new AgentStatusObservedPaneIdentities()
  const observedStatusCapture = new AgentStatusObservedPaneIdentityCapture(observedPaneIdentities)
  uninstallObservedStatusIdentity = observedStatusCapture.subscribe(agentHookServer)
  const { startLoftdStats } = await import('../loftd/host-runtime/loftd-stats')
  const stats = startLoftdStats(runtimeUserDataPath, agentHookServer, registerCleanup, profileStore)
  await startLoftdAgentHookServer(agentHookServer, {
    env: host.agentHookEnv ?? 'production',
    userDataPath: runtimeUserDataPath,
    endpointNamespace: host.agentHookEndpointNamespace,
    statusHooksEnabled: isAgentStatusHooksEnabled(profileStore.getSettings()),
    holdIngress: loftdCandidateUncommitted()
  })

  // Reconcile, daemon and runtime all consume this environment.
  await timed('login-env-wait', () => loginEnvironment)
  const managedAgentHooks = startLoftdManagedAgentHooks(
    profileStore,
    (enabled) => agentHookServer.setStatusHooksEnabled(enabled),
    registerCleanup
  )

  // Boots the chat writer during the daemon wait, after login env; restoration consumes this attempt.
  const { installLegacyJournalRetirementRelay } =
    await import('../native-chat/agent-session-journal/journal-legacy-retirement-relay')
  registerCleanup(installLegacyJournalRetirementRelay())
  const chatJournal = await startLoftdAgentSessionRecordStoreOpen(profileStore)

  // Install the daemon provider before PTY handlers can route their first call.
  await daemonStartup

  // Runtime constructor callbacks use this index only after it is installed.
  let sessionSearch: { apply(settings: AiVaultSearchSettings): void; dispose(): void } | null = null
  const { loftdCodexAccountHomes } =
    await import('../loftd/account-launch/loftd-codex-account-homes')
  const getSettings = () => profileStore.getSettings()
  const codexAccountHomes = loftdCodexAccountHomes(getSettings, registerCleanup)

  // Gates open where each phase finishes today; RPC starts after all of them.
  const featureReadiness = installLoftdFeatureReadiness()
  const { createLoftdAccountServices } =
    await import('../loftd/account-launch/loftd-account-services')
  const accountLaunch = createLoftdAccountServices({
    store: profileStore,
    setClaudeStatusLineListener: (listener) =>
      agentHookServer.setClaudeStatusLineListener(listener),
    registerCleanup,
    clientCodexHomes: codexAccountHomes
  })
  const { loadAgentSessionClaimSigner } =
    await import('../runtime/agent-session/ownership/agent-session-claim-identity')
  const { createLoftdPairedEnvironmentOptions } =
    await import('../loftd/host-runtime/loftd-paired-environment-options')
  const pairedEnvironments = createLoftdPairedEnvironmentOptions()
  const getAdditionalCodexHomePaths = (): readonly string[] =>
    codexAccountHomes.listSessionHomes().concat(accountLaunch?.listCodexSessionHomes() ?? [])
  const { runtime } = createSharedLoftRuntime({
    store: profileStore,
    stats,
    agentSessionClaimSigner: loadAgentSessionClaimSigner(runtimeUserDataPath, runtimeUserDataPath),
    agentHookServer,
    observedPaneIdentities,
    legacyStructuredSessionTabIds: chatJournal.open.legacySessionTabIds,
    accounts: {
      getAdditionalAiVaultCodexHomePaths: getAdditionalCodexHomePaths,
      ...accountLaunch?.runtimeDeps
    },
    pairedEnvironments: pairedEnvironments.runtimeOptions,
    desktopHost: host.desktopTerminal,
    ptyHost: {
      canRecoverPersistentLocalPtys: () => getDaemonProvider() !== null,
      areFreshLocalPtysPersistent: () => daemonOwnsFreshPersistentPtys(),
      headlessTerminalScrollbackRows: resolveDaemonSessionScrollbackRows()
    },
    applySessionSearchSettings: (before, after) => {
      const next = changedAiVaultSearchSettings(before, after)
      if (next) {
        sessionSearch?.apply(next)
      }
    }
  })
  bindLoftdStopTerminalAdmission(runtime.terminalUpdateAdmission)
  profileShutdown.paneGrids = profileShutdown.paintLedger = runtime
  runtime.beginStructuredAgentSessionStartupOpen(chatJournal.maintenanceAfter, chatJournal.open)
  const relay = await attachLoftdRuntimeServices({
    runtime,
    store: profileStore,
    userDataPath: runtimeUserDataPath,
    registerCleanup,
    attachAccounts: () => accountLaunch?.attachToRuntime(runtime)
  })
  // Restore prior desktop-pushed account selection before automations or CLI launches.
  const { restoreLoftdHostAccountLaunchEnv } =
    await import('../loftd/account-launch/loftd-host-account-launch-env-store')
  restoreLoftdHostAccountLaunchEnv(runtime, runtimeUserDataPath)
  featureReadiness.open('accounts')
  sessionSearch = await startLoftdHostSearchAndModels(profileStore, runtimeUserDataPath)
  featureReadiness.open('sessionSearch')
  await repairLoftdDuplicatePtyPanes(profileStore, runtime)

  // Status changes must republish session.tabs to paired clients.
  const getRuntime = () => runtime
  uninstallHookStatusRepublish = installHookStatusSessionTabsRepublish(agentHookServer, getRuntime)
  registerCleanup(runtime.attachAgentStatusStore(agentHookServer))
  host.installDesktopAgentStatusPublisher?.(runtime, agentHookServer, registerCleanup)

  // Headless registration threads Store into persistence; account homes prefer client then host selection.
  // WSL has no host selection and keeps the desktop-prepared environment.
  await registerHeadlessPtyRuntime(
    runtime,
    async (target, launchEnv, context) =>
      (await codexAccountHomes.selectLaunchHome(target, launchEnv, context)) ??
      (accountLaunch ? accountLaunch.prepareCodexHome(target, launchEnv, context) : null),
    getSettings,
    accountLaunch?.prepareClaudeAuth,
    profileStore,
    accountLaunch?.prepareCodexSessionResume,
    host.desktopTerminal
  )

  // Recover browser/orchestration authority before clients attach to the runtime graph.
  attachSharedRuntimeHostPorts(runtime, {})

  await restoreLoftdTerminalAuthority(runtime, timed, featureReadiness)
  runtime.agentTransitions.seedRestoredRows()
  void runtime.sidebarFacts?.reconcileSortStampTiers(getLocalPtyProvider())

  registerLoftdRuntimeShutdownSteps(runtime, profileStore, registerCleanup)
  returnFreePagesAtStop = () => maintainLoftdOrchestrationDbAtQuit(runtime)
  // Recovery establishes terminal/dispatch identities before fencing observations; replay startup statuses into the resume recorder too.
  const hooks = bindSharedRuntimeAgentHooks(
    runtime,
    agentHookServer,
    observedPaneIdentities,
    observedStatusCapture
  )
  registerCleanup(hooks)
  await publishLoftdRuntimeGraph(runtime)

  const connector = await installLoftdConnectorHost(runtime, profileStore, registerCleanup)

  const bindHost = resolveLoftdBindHost(host.options.bind)
  const rpc = createLoftdRuntimeRpcServer(runtime, runtimeUserDataPath, host.options, bindHost)
  pairedEnvironments.bindRpc(rpc)
  runtime.setAgentSenderPeerKey(() => rpc.getE2EEPublicKey())
  // Stop RPC before cleanup can tear down writers and runtime state.
  registerCleanup(() => rpc.stop())
  await timed('rpc', () => rpc.start())
  // Nothing below may reach a client until a candidate's supervisor has durably committed it.
  const collectHealth = await commitLoftdCandidateWithHealth(
    () =>
      collectLoftdHealth(
        getAppEnvironment().getVersion(),
        profileStateAuthority,
        idleExitStartup.previousIdleStop
      ),
    () => ({
      pid: process.pid,
      runtimeId: runtime.getRuntimeId(),
      boundEndpoint: rpc.getWebSocketEndpoint()
    })
  )
  rpc.openCommittedAdmission()
  await agentHookServer.openHeldIngress()
  worktreeRemovalLifetime.resume(() => runtime.finishInterruptedWorktreeRemovals())
  void import('../workspaces/removal/worktree-trash')
    .then(async ({ collectWorktreeTrashSweepRoots, sweepStaleWorktreeTrash }) =>
      sweepStaleWorktreeTrash(
        await collectWorktreeTrashSweepRoots(profileStore.getRepos(), profileStore.getSettings(), {
          signal: worktreeRemovalLifetime.signal
        }),
        { signal: worktreeRemovalLifetime.signal }
      )
    )
    .catch((error) => {
      console.warn('[worktrees] Failed to sweep leftover worktree directories:', error)
    })
  const { automations } = startLoftdSchedulers(runtime, profileStore, usageClients, registerCleanup)
  connector.connect()
  relay.start(rpc)
  console.error(`[orcad] ${describeLoftdBindExposure(bindHost)}`)

  const readiness = await buildLoftdServeReadiness({
    options: host.options,
    runtimeId: runtime.getRuntimeId(),
    rpc,
    collectHealth
  })

  await new ServeReadinessPublisher().publish(readiness, servePublishMode(host.options))
  // Background chat-journal maintenance, CI-line watches and runtime release reclaim start once this host is serving.
  chatJournal.serving(runtime)
  await startLoftdManagedRuntimeReleases(runtime)
  report()
  managedAgentHooks.readinessPublished()

  await idleExitStartup.start({
    rpc,
    agentStates: () => agentHookServer.getStatusSnapshot(),
    hasStagedMigration: () => profileStore.hasStagedLoftdMigrationCatalog(),
    automationsBusy: () => loftdSchedulersKeepHostBusy(runtime, profileStore),
    emulatorsBusy: async () =>
      (await runtime.getEmulatorBridge()?.hasLiveManagedSessions()) ?? false,
    registerCleanup
  })
  host.exposeRuntime?.(runtime, profileStore, { stats, automations, getAdditionalCodexHomePaths })
  return { readiness }
}
