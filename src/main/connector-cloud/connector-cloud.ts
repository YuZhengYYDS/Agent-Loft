// Type-only contract for the retired Agent Loft Cloud connector client (always null in local Agent Loft).
import type { z } from 'zod'
import type { ConnectorCloudStatus } from '../../shared/bots/connector-cloud-status'
import type { ConnectorConversation } from '../../shared/connectors/connector-cloud-contract'
import type { ConnectorResult } from './connector-cloud-request'
import type { ConnectorTransport } from './connector-machine'
import type { ConnectorRefResolver } from './connector-ref-resolution'
import type {
  ConnectorBotPostBody,
  ConnectorReplyBody,
  postConnectorBotMessage,
  postConnectorReply
} from './connector-replies'
import type { ConnectorCallOptions } from './connector-transport'

export type ConnectorBotListFacts = {
  threadReplies: boolean
  githubEvents2: boolean
  githubWorkflows: boolean
  githubCiFinished: boolean
}

export type ConnectorShareRead = <TSchema extends z.ZodType>(
  path: string,
  schema: TSchema,
  options?: { signal?: AbortSignal; timeoutMs?: number }
) => Promise<ConnectorResult<z.infer<TSchema>>>

export type ConnectorCloud = {
  readonly invites: {
    readonly up: boolean
    listen: (listener: (event: 'shares-changed' | 'opened' | 'closed') => void) => () => void
    stop: () => void
  }
  signedInAccount(): string | null
  knownAccount(): string | null
  signedIn(): void
  connect(): void
  helloInputsChanged(): void
  accountChanged(): void
  needsSignIn(): boolean
  botListFacts(): ConnectorBotListFacts
  status(): ConnectorCloudStatus
  signOutStarted(): void
  fence(): void
  signOutFinished(): void
  origin(): string
  call<TSchema extends z.ZodType>(
    path: string,
    body: unknown,
    schema: TSchema,
    options?: ConnectorCallOptions
  ): Promise<ConnectorResult<z.infer<TSchema>>>
  readShares: ConnectorShareRead
  isIdle(): boolean
  cloudFeatures(): ReadonlySet<string> | null
  loftAccountName(): string
  takesThreadReplies(): boolean
  refResolver(): ConnectorRefResolver | null
  repliesFilled(): void
  turnEndPending(conversation: ConnectorConversation, turnId: number): boolean
  reply(
    body: ConnectorReplyBody,
    proceed?: () => boolean,
    observe?: (transport: ConnectorTransport) => ConnectorTransport
  ): ReturnType<typeof postConnectorReply> | null
  postAsBot(
    botId: string,
    body: ConnectorBotPostBody
  ): ReturnType<typeof postConnectorBotMessage> | null
}
