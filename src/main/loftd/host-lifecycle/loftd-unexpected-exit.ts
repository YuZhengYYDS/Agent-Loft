import { uptime } from 'node:os'
import type { LoftdUnexpectedExit } from '../../../shared/remote-runtime/loftd-lifecycle/loftd-unexpected-exit'
import type { LoftdLockRecord } from '../instance-lock/loftd-instance-lock-record'

/** A reclaimed loftd lock from this boot means that run died; without boot evidence a reboot cannot be ruled out. */
export function reclaimedUnexpectedExit(
  holder: LoftdLockRecord,
  self: Pick<LoftdLockRecord, 'bootId'>,
  // Linux reads the kernel boot time; elsewhere the OS uptime gives it.
  bootStartedAtMs: number = Date.now() - uptime() * 1000
): LoftdUnexpectedExit | null {
  const sameBoot =
    holder.bootId && self.bootId
      ? holder.bootId === self.bootId
      : Date.parse(holder.acquiredAt) >= bootStartedAtMs
  return holder.role !== 'desktop' && sameBoot
    ? { pid: holder.pid, version: holder.version, acquiredAt: holder.acquiredAt }
    : null
}

let previousUnexpectedExit: LoftdUnexpectedExit | null = null
let runFailed = false

/** A fatal stop keeps the instance lock, so the next start reports this run as unexpected. */
export function markLoftdRunFailed(): void {
  runFailed = true
}

export function loftdRunFailed(): boolean {
  return runFailed
}

/** Set once from the startup lock acquisition, before readiness publishes health. */
export function recordLoftdPreviousUnexpectedExit(exit: LoftdUnexpectedExit | null): void {
  previousUnexpectedExit = exit
}

export function loftdPreviousUnexpectedExit(): LoftdUnexpectedExit | null {
  return previousUnexpectedExit
}
