// Window-only: this desktop's own Agent Loft account creates a paired computer's bot app with its Slack
// grant, from a click in this app's window. No runtime RPC reaches this, so no paired client can.
import { ipcMain } from 'electron'
import type { IpcHandleRegistrar } from './lazy-ipc-handle-group'
import { z } from 'zod'
import { lazyZodSchema } from '../../shared/schema/lazy-zod-schema'
import type { ConnectorCloud } from '../connector-cloud/connector-cloud'
import {
  BOT_SLACK_DESKTOP_ERRORS,
  type BotSlackResult,
  type ConnectorBotSlackAppResponse
} from '../../shared/connector-bot-slack-contract'

// The cloud's own bound on a code.
const RedeemArgs = lazyZodSchema(() => z.object({ code: z.string().min(1).max(128) }))

export function registerSlackHandOffHandlers(
  _cloud: () => ConnectorCloud | null,
  ipc: IpcHandleRegistrar = ipcMain
): void {
  if (ipc === ipcMain) {
    ipcMain.removeHandler('slackHandOff:redeem')
  }
  ipc.handle(
    'slackHandOff:redeem',
    async (_event, raw: unknown): Promise<BotSlackResult<ConnectorBotSlackAppResponse>> => {
      RedeemArgs.parse(raw)
      return { ok: false, error: BOT_SLACK_DESKTOP_ERRORS.signedOut }
    }
  )
}
