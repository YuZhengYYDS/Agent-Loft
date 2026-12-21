/** A supervised foreground server's side of its supervisor's IPC channel. Losing the channel ends this process; a candidate serves nothing until its cutover commits. */
import {
  LOFT_SERVE_CANDIDATE_TXN_ENV,
  LOFT_SERVE_SUPERVISOR_IPC_ENV,
  LOFTD_SUPERVISOR_IPC_VERSION,
  loftdSupervisorMessage,
  parseLoftdSupervisorMessage,
  type LoftdCandidateBound,
  type LoftdSupervisorMessage
} from '../../../shared/remote-runtime/serve-supervisor/loftd-supervised-update-handoff'

type SupervisedProcess = {
  env: NodeJS.ProcessEnv
  connected?: boolean
  send?: (message: unknown) => boolean
  on(event: string, listener: (value: unknown) => void): unknown
  off(event: string, listener: (value: unknown) => void): unknown
}

export class LoftdSupervisorLostError extends Error {
  constructor(reason: string) {
    super(`The update supervisor is gone (${reason}); this server stops without serving.`)
  }
}

let owned = false
let candidate: LoftdCandidateCommit | null = null

/** One cutover's gate: `arm` before the profile is taken, `commit` before anything is served. */
class LoftdCandidateCommit {
  private readonly lost = Promise.withResolvers<never>()
  private readonly received = new Map<'arm' | 'commit', PromiseWithResolvers<void>>([
    ['arm', Promise.withResolvers<void>()],
    ['commit', Promise.withResolvers<void>()]
  ])
  committed = false
  // Answer in the name the supervisor's `arm` used: a 1.7.x supervisor reads only its own.
  private replyType: LoftdSupervisorMessage['type'] | undefined

  constructor(
    private readonly txn: string,
    private readonly host: SupervisedProcess
  ) {
    // Every waiter races `lost`; an unobserved rejection must not take the process down first.
    this.lost.promise.catch(() => {})
    host.on('message', this.onMessage)
    host.on('disconnect', this.onDisconnect)
    if (!host.connected) {
      this.abort('channel closed before start')
    }
  }

  private readonly onMessage = (value: unknown): void => {
    const message = parseLoftdSupervisorMessage(value, this.txn)
    if (message && message.kind !== 'bound') {
      this.replyType = message.type
      this.received.get(message.kind)?.resolve()
    }
  }

  private readonly onDisconnect = (): void => this.abort('channel closed')

  abort(reason: string): void {
    this.lost.reject(new LoftdSupervisorLostError(reason))
  }

  private async until(kind: 'arm' | 'commit'): Promise<void> {
    const waiter = this.received.get(kind)
    await Promise.race([waiter?.promise, this.lost.promise])
  }

  armed(): Promise<void> {
    return this.until('arm')
  }

  /** Reports the bound endpoint privately, then holds until the supervisor's durable commit. */
  async commit(bound: () => Promise<LoftdCandidateBound>): Promise<void> {
    const message: LoftdSupervisorMessage = loftdSupervisorMessage(
      this.txn,
      { kind: 'bound', bound: await Promise.race([bound(), this.lost.promise]) },
      this.replyType
    )
    if (this.host.connected) {
      this.host.send?.(message)
    } else {
      this.abort('channel closed before the bound report')
    }
    await this.until('commit')
    this.committed = true
    this.host.off('message', this.onMessage)
  }
}

/** Reads this launch's supervision once, before anything else can inherit the variables. */
export function takeLoftdSupervisorChannel(host: SupervisedProcess = process): {
  owned: boolean
  armed: () => Promise<void>
} {
  owned =
    (host.env.AGENT_LOFT_SERVE_SUPERVISOR_IPC ?? host.env[LOFT_SERVE_SUPERVISOR_IPC_ENV]) ===
      LOFTD_SUPERVISOR_IPC_VERSION && typeof host.send === 'function'
  const txn = host.env.AGENT_LOFT_SERVE_CANDIDATE_TXN ?? host.env[LOFT_SERVE_CANDIDATE_TXN_ENV]
  delete host.env.AGENT_LOFT_SERVE_SUPERVISOR_IPC
  delete host.env[LOFT_SERVE_SUPERVISOR_IPC_ENV]
  delete host.env.AGENT_LOFT_SERVE_CANDIDATE_TXN
  delete host.env[LOFT_SERVE_CANDIDATE_TXN_ENV]
  candidate = owned && txn ? new LoftdCandidateCommit(txn, host) : null
  return { owned, armed: () => candidate?.armed() ?? Promise.resolve() }
}

/** The supervisor's channel ends this server on disconnect, as the bundled launcher's does. */
export function loftdSupervisorOwnsLifetime(): boolean {
  return owned
}

/** True while a candidate must answer no client and publish nothing. */
export function loftdCandidateUncommitted(): boolean {
  return candidate !== null && !candidate.committed
}

/** Holds a candidate until its commit and returns the health collector readiness must use: the verdict the supervisor judged is reused, so a launch collects health once either way. */
export async function commitLoftdCandidateWithHealth(
  collect: () => Promise<LoftdCandidateBound['health']>,
  endpoint: () => Omit<LoftdCandidateBound, 'health'>
): Promise<() => Promise<LoftdCandidateBound['health']>> {
  if (!candidate) {
    return collect
  }
  let health: LoftdCandidateBound['health'] | undefined
  await candidate.commit(async () => ({ ...endpoint(), health: (health = await collect()) }))
  return async () => health ?? collect()
}

/** A stop must not wait on a commit that will never come. */
export function abortLoftdCandidateCommit(reason: string): void {
  if (candidate && !candidate.committed) {
    candidate.abort(reason)
  }
}
