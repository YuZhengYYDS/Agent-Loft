import { LoftdWindowsLaunchFailedError } from '../install/loftd-remote-launch-windows'
import { LoftdLaunchReadinessError } from './loftd-active-readiness'

/** A launch that ended a run: it never became ready, or the host reported it could not start. */
export function isLoftdLaunchFailure(error: unknown): error is Error {
  return (
    error instanceof LoftdLaunchReadinessError || error instanceof LoftdWindowsLaunchFailedError
  )
}

/** Only a readiness failure had a running loftd, whose death the next loftd will report. */
export function loftdLaunchFailureRanProcess(error: Error): boolean {
  return error instanceof LoftdLaunchReadinessError
}
