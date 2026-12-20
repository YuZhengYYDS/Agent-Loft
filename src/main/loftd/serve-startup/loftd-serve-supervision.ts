// `orca serve --supervise` runs orcad under a service manager, which restarts it routinely.
import process from 'node:process'
import { LOFT_SERVE_SUPERVISED_ENV } from '../../../shared/remote-runtime/serve-supervisor/serve-supervised-terminal-durability'

/** A supervised service must not hand out terminals that its next restart would kill. */
export class LoftdTerminalsNotDurableError extends Error {
  constructor(readonly daemonFailure: string) {
    super(
      `The terminal daemon did not start (${daemonFailure}). This server runs under a service ` +
        'manager, so it will not start with terminals that a restart would lose; the supervisor ' +
        'retries with backoff.'
    )
    this.name = 'OrcadTerminalsNotDurableError'
  }
}

/** Read once and drop it, so nothing orcad starts inherits it. */
export function takeLoftdServeSupervision(env: NodeJS.ProcessEnv = process.env): boolean {
  const supervised = (env.AGENT_LOFT_SERVE_SUPERVISED ?? env[LOFT_SERVE_SUPERVISED_ENV]) === '1'
  delete env.AGENT_LOFT_SERVE_SUPERVISED
  delete env[LOFT_SERVE_SUPERVISED_ENV]
  return supervised
}
