import { errorMessage } from '../../../shared/errors/error-message'
import {
  LoftdPreflightUnansweredError,
  preflightInstalledLoftd
} from '../install/loftd-remote-preflight'

type LoftdCandidatePreflightFailure = {
  // A failed preflight is remembered as host incompatibility; an unanswered one is retried next connect.
  code: 'orcad_candidate_preflight_failed' | 'orcad_candidate_preflight_unanswered'
  failure: string
}

/** Preflight before any stop; asked to, the candidate also names the daemon generations under the served data root. */
export async function preflightLoftdCandidate(
  options: Omit<Parameters<typeof preflightInstalledLoftd>[0], 'probeDaemonsUnder'> & {
    userDataDir: string
  },
  probeDaemons: boolean
): Promise<
  { hostDaemonProtocols: readonly number[] | undefined } | LoftdCandidatePreflightFailure
> {
  try {
    const answer = await preflightInstalledLoftd({
      ...options,
      ...(probeDaemons ? { probeDaemonsUnder: options.userDataDir } : {})
    })
    return { hostDaemonProtocols: answer.liveDaemonProtocols ?? undefined }
  } catch (error) {
    options.signal?.throwIfAborted()
    return {
      code:
        error instanceof LoftdPreflightUnansweredError
          ? 'orcad_candidate_preflight_unanswered'
          : 'orcad_candidate_preflight_failed',
      failure: `Candidate profile preflight failed; the incumbent was not stopped: ${errorMessage(error)}`
    }
  }
}
