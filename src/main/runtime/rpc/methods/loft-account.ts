import { defineMethod, defineStreamingMethod, type RpcContext } from '../core'
import { rpcCallerOperationKey } from '../callers/rpc-caller-identity'
import type { LoftServerSignIn } from '../../../loft-profiles/loft-server-sign-in'
import { resolveLoftServerSignIn } from '../../../loft-profiles/loft-server-sign-in-slot'
import {
  LoftAccountSelectOrgParams,
  LoftAccountSignInCompleteParams,
  LoftAccountSignInFlowParams,
  LoftAccountSignInStartParams,
  LoftAccountSignInWaitParams,
  LoftAccountUnsubscribeParams
} from '../../../../shared/rpc-contract/loft-account-params'

// Per-process counter: same-millisecond subscriptions must not evict each other's cleanup.
let subscriptionSeq = 0

async function server(): Promise<LoftServerSignIn> {
  const installed = await resolveLoftServerSignIn()
  if (!installed) {
    throw new Error(
      'Signing in to Agent Loft is not available on this host. Update Agent Loft on it.'
    )
  }
  return installed
}

function flowOwner({ caller }: Pick<RpcContext, 'caller'>): string {
  if (!caller) {
    throw new Error('This client cannot sign this host in.')
  }
  return rpcCallerOperationKey(caller)
}

// `workspace`: anyone who can run commands here could run the sign-in in a terminal anyway.
export const LOFT_ACCOUNT_METHODS = [
  defineMethod({
    name: 'loftAccount.status',
    permission: 'workspace',
    share: 'not-shared',
    params: null,
    handler: async () => (await server()).status()
  }),
  defineMethod({
    name: 'loftAccount.signIn.start',
    permission: 'workspace',
    share: 'not-shared',
    params: LoftAccountSignInStartParams,
    handler: async ({ switchAccount, approveInBrowser }, ctx) =>
      (await server()).startSignIn(flowOwner(ctx), switchAccount ? 'switch-account' : 'sign-in', {
        approveInBrowser
      })
  }),
  defineMethod({
    name: 'loftAccount.signIn.wait',
    permission: 'workspace',
    share: 'not-shared',
    params: LoftAccountSignInWaitParams,
    handler: async ({ flowId, afterRevision }, ctx) =>
      (await server()).waitSignIn(flowOwner(ctx), flowId, afterRevision, ctx.signal)
  }),
  defineMethod({
    name: 'loftAccount.signIn.complete',
    permission: 'workspace',
    share: 'not-shared',
    params: LoftAccountSignInCompleteParams,
    handler: async ({ flowId, code, state, redirectUri }, ctx) =>
      (await server()).completeSignIn(flowOwner(ctx), flowId, { code, state, redirectUri })
  }),
  defineMethod({
    name: 'loftAccount.signIn.cancel',
    permission: 'workspace',
    share: 'not-shared',
    params: LoftAccountSignInFlowParams,
    handler: async ({ flowId }, ctx) => (await server()).cancelSignIn(flowOwner(ctx), flowId)
  }),
  defineMethod({
    name: 'loftAccount.selectOrg',
    permission: 'workspace',
    share: 'not-shared',
    params: LoftAccountSelectOrgParams,
    handler: async ({ orgId }) => (await server()).selectOrg(orgId)
  }),
  defineMethod({
    name: 'loftAccount.signOut',
    permission: 'workspace',
    share: 'not-shared',
    params: null,
    handler: async () => (await server()).signOut()
  }),
  defineStreamingMethod({
    name: 'loftAccount.subscribe',
    permission: 'workspace',
    share: 'not-shared',
    params: null,
    handler: async (_params, { runtime, connectionId }, emit) => {
      const account = await server()
      await new Promise<void>((resolve) => {
        const unsubscribe = account.onChanged((status) => emit({ type: 'status', status }))
        const subscriptionId = `loft-account-${connectionId ?? 'inproc'}-${++subscriptionSeq}`
        runtime.registerSubscriptionCleanup(
          subscriptionId,
          () => {
            unsubscribe()
            emit({ type: 'end' })
            resolve()
          },
          connectionId
        )
        emit({ type: 'ready', subscriptionId, status: account.status() })
      })
    }
  }),
  defineMethod({
    name: 'loftAccount.unsubscribe',
    permission: 'workspace',
    share: 'not-shared',
    params: LoftAccountUnsubscribeParams,
    handler: async ({ subscriptionId }, { runtime }) => {
      runtime.cleanupSubscription(subscriptionId)
      return { unsubscribed: true }
    }
  })
]
