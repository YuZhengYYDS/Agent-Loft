// Local bot connector RPC calls (Lark, iMessage, Telegram) routed to a bot's execution host.
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import type { ExecutionHostId } from '../../../shared/execution-host/execution-host'
import {
  BOT_SLACK_DESKTOP_ERRORS,
  type BotSlackResult
} from '../../../shared/connector-bot-slack-contract'
import type {
  ConnectorTelegramCheckPrivacyResult,
  ConnectorTelegramClaimResult,
  ConnectorTelegramDiagnosticsResult,
  ConnectorTelegramFinishConnectResult,
  ConnectorTelegramPairingPollResult,
  ConnectorTelegramPairingStartResult,
  ConnectorTelegramPeopleResult,
  ConnectorTelegramState
} from '../../../shared/connector-bot-telegram-contract'
import { botHostTarget } from './bot-hosts'

export { call as connectorHostCall }

/** An unreachable host, or one too old to have the method, reads as a plain failure. */
function call<T>(
  hostId: ExecutionHostId,
  method: string,
  params?: unknown,
  timeoutMs?: number,
  scope?: { requiredCapability?: string; expectedEnvironmentPairingRevision?: number }
): Promise<BotSlackResult<T>> {
  const target = botHostTarget(hostId)
  const requiredCapability = scope?.requiredCapability
  return callRuntimeRpc<BotSlackResult<T>>(target, method, params, {
    timeoutMs,
    ...(scope?.expectedEnvironmentPairingRevision === undefined
      ? {}
      : { expectedEnvironmentPairingRevision: scope.expectedEnvironmentPairingRevision }),
    ...(requiredCapability
      ? {
          paramsForStatus: (status) => {
            if (
              target.kind === 'environment' &&
              !status?.capabilities?.includes(requiredCapability)
            ) {
              throw new Error('host_lacks_required_capability')
            }
            return params
          }
        }
      : {})
  }).catch(() => ({
    ok: false,
    error: BOT_SLACK_DESKTOP_ERRORS.failed
  }))
}

export function botTelegramCalls(hostId: ExecutionHostId) {
  return {
    state: () => call<ConnectorTelegramState>(hostId, 'bots.telegram.state'),
    startPairing: (args: {
      botId: string
      replaceTelegramBotId?: string
      profilePhotoJpeg?: string
    }) => call<ConnectorTelegramPairingStartResult>(hostId, 'bots.telegram.startPairing', args),
    pollPairing: (args: { pairingId: string }) =>
      call<ConnectorTelegramPairingPollResult>(hostId, 'bots.telegram.pollPairing', args),
    cancelPairing: (args: { pairingId: string }) =>
      call<undefined>(hostId, 'bots.telegram.cancelPairing', args),
    clearWebhookAndConnect: (args: { pairingId: string }) =>
      call<ConnectorTelegramFinishConnectResult>(
        hostId,
        'bots.telegram.clearWebhookAndConnect',
        args
      ),
    connectToken: (args: { botId: string; token: string; replaceTelegramBotId?: string }) =>
      call<ConnectorTelegramClaimResult>(hostId, 'bots.telegram.connectToken', args),
    claimState: (args: { telegramBotId: string }) =>
      call<ConnectorTelegramClaimResult>(hostId, 'bots.telegram.claimState', args),
    checkPrivacy: (args: { telegramBotId: string }) =>
      call<ConnectorTelegramCheckPrivacyResult>(hostId, 'bots.telegram.checkPrivacy', args),
    retry: (args: { telegramBotId: string }) =>
      call<undefined>(hostId, 'bots.telegram.retry', args),
    people: (args: { telegramBotId: string; query: string }) =>
      call<ConnectorTelegramPeopleResult>(hostId, 'bots.telegram.people', args),
    disconnect: (args: { botId: string; telegramBotId: string }) =>
      call<undefined>(hostId, 'bots.telegram.disconnect', args),
    exportDiagnostics: (args: { telegramBotId: string }) =>
      call<ConnectorTelegramDiagnosticsResult>(hostId, 'bots.telegram.exportDiagnostics', args)
  }
}
