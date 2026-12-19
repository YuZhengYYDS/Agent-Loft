import { getSecretStore } from '../../shared/secure-storage/secret-store'
import { runAfterFirstWindowShown } from '../startup/main-window/first-window-deferral'
import { reportSecretProtectionGap } from './secret-protection-report'

/** Defer diagnostic keyring probes: locked Linux keyrings can block startup for 76s (STA-5765). */

// GPU failures can prevent ready-to-show; bound the diagnostic deferral.
const REPORT_FALLBACK_MS = 15_000

export function scheduleSecretProtectionGapReport({
  deferUntilFirstWindow,
  skipInDevelopment = false,
  awaitPty,
  ...options
}: {
  dataFile: string
  force?: boolean
  log?: (message: string) => void
  /** Serve probes inline before readiness so a blocking keyring cannot stall paired clients. */
  deferUntilFirstWindow: boolean
  /** Development profiles are disposable/isolated and must not trigger OS keychain UI. */
  skipInDevelopment?: boolean
  awaitPty?: () => Promise<void>
}): void {
  if (skipInDevelopment && !options.force) {
    return
  }

  if (!deferUntilFirstWindow) {
    reportSecretProtectionGap(options)
    return
  }

  // Deferred throws become fatal uncaught exceptions instead of promise rejections (#9441).
  const report = async (): Promise<void> => {
    try {
      const adapter = process.platform === 'darwin' ? getSecretStore().asyncProtection : undefined
      if (adapter) {
        const protectedAtRest = await adapter.isProtectedAsync()
        reportSecretProtectionGap(
          options,
          protectedAtRest
            ? null
            : 'The OS keychain is unavailable. Check the login keychain before saving secrets.'
        )
      } else {
        reportSecretProtectionGap(options)
      }
    } catch (error) {
      try {
        ;(options.log ?? console.warn)(
          `[secrets] could not run the deferred protection report: ${String(error)}`
        )
      } catch {
        // Diagnostics must survive a throwing log sink.
      }
    }
  }

  // A synchronous keychain lookup can starve the terminal child's ready event on first launch.
  runAfterFirstWindowShown(() => {
    if (awaitPty) {
      void awaitPty().then(report, report)
    } else {
      void report()
    }
  }, REPORT_FALLBACK_MS)
}
