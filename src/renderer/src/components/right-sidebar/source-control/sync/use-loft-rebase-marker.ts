import { useEffect } from 'react'
import type { GitUpstreamStatus } from '../../../../../../shared/git/status/git-status-types'
import type { SourceControlWorktreeOperationState } from '../panel/use-worktree-operation-state'
import type { LoftRebaseMarker } from '../panel/worktree-operation-store'
import { loftRebaseMarkerIsRetired, loftRebaseMarkerMatches } from './loft-rebase-marker'

/** After Agent Loft's own rebase, hide Pull/Sync/FF/Push while the branch still diverges from the same tip. */
export function useLoftRebaseMarker({
  branchName,
  operationStore,
  loftRebase,
  remoteStatus
}: {
  branchName: string
  operationStore: SourceControlWorktreeOperationState['operationStore']
  loftRebase: LoftRebaseMarker | null
  remoteStatus: GitUpstreamStatus | undefined
}): boolean {
  const applies =
    loftRebase !== null && loftRebaseMarkerMatches(loftRebase, branchName, remoteStatus)
  const retired =
    loftRebase !== null && loftRebaseMarkerIsRetired(loftRebase, branchName, remoteStatus)
  // Readings right after the rebase are still pre-rebase ones; only a seen match arms mismatch retirement.
  const promote = applies && loftRebase?.state === 'done'
  const matchedBehind = remoteStatus?.behind
  useEffect(() => {
    const current = operationStore.getState().loftRebase
    if (retired) {
      operationStore.setState({ loftRebase: null })
    } else if (promote && current) {
      operationStore.setState({
        loftRebase: { ...current, state: 'active', behind: matchedBehind }
      })
    }
  }, [matchedBehind, operationStore, promote, retired])
  return applies && !retired
}
