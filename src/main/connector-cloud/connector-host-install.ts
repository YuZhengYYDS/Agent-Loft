// Local connector hosts (iMessage, Telegram, Lark) installed on desktop, serve, and orcad hosts.
import { ConnectorGitHubInstallations } from './connector-github-installations'
import type { ConnectorRuntimeKind } from './connector-machine'
import { connectorAccount } from './connector-token-mint'
import { botAccessHost } from '../bots/bot-access-host'
import { botAccessSeenFile, createBotAccessRequestWatch } from '../bots/bot-access-request-watch'
import { runtimeBotOwnerNotice } from '../bots/bot-could-not-finish'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'
import type { Store } from '../persistence/loading-store/store'
import { runtimeConversationHost } from '../external-conversations/external-conversation-runtime-host'
import { imessageConnectorOn } from '../imessage/imessage-switch'
import { installTelegramHost } from '../telegram/telegram-host-install'
import { installLarkHost } from '../lark/lark-host-install'
import { BOT_SLACK_DESKTOP_ERRORS } from '../../shared/connector-bot-slack-contract'

export type ConnectorHostOptions = {
  runtime: OrcaRuntimeService
  store: Store
  /** This host's own data folder, so local connectors store credentials per profile. */
  userDataPath: string
  /** From the caller: a server never says it is a desktop. */
  kind: ConnectorRuntimeKind
  /** Quitting or relaunching: nothing new starts. */
  isFenced: () => boolean
}

export type ConnectorHost = {
  gitHubInstallations: ConnectorGitHubInstallations
  /** No-op in local Agent Loft (no cloud Linear login refresh). */
  refreshLinearLogins: () => void
  /** Stops the host work's timers, for a host that stops without exiting. */
  stop: () => void
}

/** Installs local bot connectors (iMessage, Telegram, Lark); cloud connectors are disabled in local Agent Loft. */
export function installConnectorHost({
  runtime,
  store,
  userDataPath,
  kind,
  isFenced
}: ConnectorHostOptions): ConnectorHost {
  runtime.botCloudAuth = null
  runtime.setConnectorCloud(null)
  const gitHubInstallations = new ConnectorGitHubInstallations({
    account: () => connectorAccount(userDataPath),
    fetchState: async () => ({ ok: false, error: BOT_SLACK_DESKTOP_ERRORS.signedOut })
  })
  const stops: (() => void)[] = []
  stops.push(
    store.onSettingsChanged((updates) => {
      if (updates.botsEnabled !== undefined) {
        runtime.notifyBotsChanged({ kinds: ['settings'] })
      }
    })
  )
  const accessWatch = createBotAccessRequestWatch({
    ...botAccessHost(runtime),
    botsEnabled: () => runtime.bots.enabled(),
    notify: runtimeBotOwnerNotice(runtime).notify,
    changed: () => runtime.notifyBotAccessRequestsChanged(),
    seen: botAccessSeenFile(userDataPath),
    now: () => Date.now()
  })
  runtime.botAccessWatch = accessWatch
  runtime.connectorGitHubInstallations = gitHubInstallations
  stops.push(accessWatch.start())
  if (imessageConnectorOn()) {
    let stopped = false
    void import('../imessage/imessage-host')
      .then(({ installIMessageHost }) => {
        if (!stopped && !isFenced() && imessageConnectorOn()) {
          runtime.imessageHost = installIMessageHost({
            runtime,
            store,
            userDataPath,
            isFenced,
            kind
          })
        }
      })
      .catch(() => {})
    stops.push(() => {
      stopped = true
      runtime.imessageHost?.stop()
      runtime.imessageHost = null
    })
  }
  const telegramInstall = installTelegramHost({
    deps: {
      userDataPath,
      getBots: () => store.getBots(),
      seam: () => runtime.getExternalConversationSeam(),
      host: () => runtimeConversationHost(runtime),
      updateBot: (id, updater) => runtime.bots.update(id, updater),
      onStateChanged: () => runtime.notifyBotsChanged({ kinds: ['settings'] })
    },
    onInstance: (service) => {
      runtime.telegramHost = service
    }
  })
  runtime.telegramHostLifecycle = telegramInstall
  stops.push(() => {
    runtime.telegramHostLifecycle = null
    telegramInstall.stop()
  })
  const larkInstall = installLarkHost({
    deps: {
      userDataPath,
      getBots: () => store.getBots(),
      seam: () => runtime.getExternalConversationSeam(),
      host: () => runtimeConversationHost(runtime),
      onStateChanged: () => runtime.notifyBotsChanged({ kinds: ['settings'] }),
      onOwnerPaired: async (botId, appId, ownerOpenId, metadata) => {
        await runtime.bots
          .update(botId, (saved) => ({
            larkApps: (saved.larkApps ?? []).map((entry) =>
              entry.appId === appId
                ? {
                    ...entry,
                    ownerOpenId,
                    ...(metadata?.botName ? { botName: metadata.botName } : {})
                  }
                : entry
            )
          }))
          .catch(() => undefined)
      }
    },
    onInstance: (service) => {
      runtime.larkHost = service
    }
  })
  runtime.larkHostLifecycle = larkInstall
  stops.push(() => {
    runtime.larkHostLifecycle = null
    larkInstall.stop()
  })
  return {
    gitHubInstallations,
    refreshLinearLogins: () => {},
    stop: () => {
      stops.splice(0).forEach((stop) => stop())
    }
  }
}
