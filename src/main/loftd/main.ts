import '../startup/adopt-agent-loft-env'
import '../memory/host-malloc-tunables-claim'
import '../ipc/pty/host-env/inherited-loft-identity-claim'
import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import process from 'node:process'
import {
  ORCAD_VERSION,
  LOFTD_VERSION_FILENAME
} from '../../shared/remote-runtime/loftd-distribution/loftd-artifacts'
import { installSiblingDir } from '../../shared/runtime/install-sibling-require'
import { main } from './serve-startup/loftd-command-startup'
import { resolveLoftdExitCode } from './serve-startup/loftd-exit-code'
import { reserveServeStdoutForReadiness } from '../server/serve-stdout-boundary'
import {
  evaluateLoftdNativePreflightReport,
  runLoftdNativePreflightVerdict
} from './native-runtime/loftd-native-preflight'
import {
  LOFTD_PROFILE_PREFLIGHT_FLAGS,
  LOFTD_STARTUP_PREFLIGHT_FLAGS
} from '../../shared/remote-runtime/loftd-distribution/loftd-profile-preflight'
import {
  LOFTD_SMOKE_LOAD_CHECK_FLAGS,
  LOFTD_STRUCTURED_PROVIDER_LOAD_CHECK_FLAGS
} from '../../shared/remote-runtime/loftd-distribution/loftd-load-check-flags'
import { onNodePtyLoadFailure } from '../providers/pty/node-pty-load-failure'
import {
  confirmBundledLoftdStartupQualified,
  discardBundledLoftdStartupQualification,
  forgetBundledLoftdStartupQualification,
  preflightBundledLoftdStartup,
  runLoftdProfilePreflight
} from './runtime-launch/loftd-profile-preflight'
import { assertLoftdServerRuntime } from './runtime-launch/loftd-bundled-runtime'
import {
  formatLoftdNativePreflightReport,
  LOFTD_NATIVE_PREFLIGHT_FLAGS
} from '../../shared/remote-runtime/loftd-distribution/loftd-native-preflight-report'
import {
  LOFTD_CANCEL_MANAGED_STOP_FLAG,
  LOFTD_COMPLETE_MANAGED_STOP_FLAG
} from '../../shared/remote-runtime/loftd-lifecycle/loftd-stop-request'
import {
  LOFTD_WINDOWS_BREAKAWAY_CONTRACT,
  WINDOWS_BREAKAWAY_LAUNCH_FLAG
} from '../../shared/remote-runtime/loftd-lifecycle/windows-breakaway-launch'
import { runWindowsBreakawayLaunchIfRequested } from './runtime-launch/windows-breakaway-launcher'
import { parseArgs } from './serve-startup/loftd-command-arguments'
import { ORCAD_RECLAIM_STALE_LOCK_FLAG } from '../../shared/remote-runtime/loftd-lifecycle/loftd-stale-lock-reclaim'
import { installFatalSignalListenerGuard } from '../crash-reporting/fatal-signal-listener-guard'
import { probeRustPtyHostReadiness } from '../pty/rust-pty-host/rust-pty-binary-path'
import { LOFTD_STARTUP_FAILURE_PREFIX } from '../../shared/remote-runtime/loftd-lifecycle/loftd-startup-failure'

// A fatal V8 trap must crash, never spin on a JS fault-signal listener.
installFatalSignalListenerGuard()

function failStartup(error: unknown): void {
  console.error(LOFTD_STARTUP_FAILURE_PREFIX, error)
  // Distinguish configuration refusals so supervisors cannot restart-spin on them.
  process.exit(resolveLoftdExitCode(error))
}

// A resolved plain-Node module graph proves the build guard; skip probes, ports and data-root locks.
if (LOFTD_SMOKE_LOAD_CHECK_FLAGS.some((flag) => process.argv.includes(flag))) {
  // Activation loads lazily at startup; load it here so the guard still covers its graph.
  void import('../backend/core-runtime-activation').then(() => process.exit(0), failStartup)
} else if (LOFTD_STRUCTURED_PROVIDER_LOAD_CHECK_FLAGS.includes(process.argv[2] ?? '')) {
  // One-shot launch and stop commands must skip server startup and preflights.
  void import('./native-runtime/loftd-structured-provider-smoke')
    .then(({ smokeLoadLoftdStructuredProviders }) => smokeLoadLoftdStructuredProviders())
    .then(() => process.exit(0))
    .catch(failStartup)
} else if (process.argv[2] === WINDOWS_BREAKAWAY_LAUNCH_FLAG) {
  runWindowsBreakawayLaunchIfRequested(LOFTD_WINDOWS_BREAKAWAY_CONTRACT, process.argv)
} else if (
  process.argv[2] === LOFTD_COMPLETE_MANAGED_STOP_FLAG ||
  process.argv[2] === LOFTD_CANCEL_MANAGED_STOP_FLAG
) {
  void import('./host-lifecycle/managed-stop/loftd-managed-stop-command').then(
    ({ runLoftdManagedStopCommandAndExit }) =>
      runLoftdManagedStopCommandAndExit(process.argv.slice(2))
  )
} else if (process.argv[2] === ORCAD_RECLAIM_STALE_LOCK_FLAG) {
  void import('./instance-lock/loftd-stale-lock-reclaim-command').then(
    ({ runLoftdStaleLockReclaimCommandAndExit }) =>
      runLoftdStaleLockReclaimCommandAndExit(process.argv.slice(2))
  )
} else {
  startLoftdProcess()
}

async function readLoftdCliVersion(): Promise<string> {
  try {
    const raw = (
      await readFile(join(installSiblingDir(dirname(__filename)), LOFTD_VERSION_FILENAME), 'utf8')
    ).trim()
    if (raw) {
      return raw
    }
  } catch {
    // Fall back to the compiled version constant when `.version` is absent (dev runs).
  }
  return ORCAD_VERSION
}

function startLoftdProcess(): void {
  try {
    const argv = process.argv.slice(2)
    if ((argv.includes('--version') || argv.includes('-v')) && parseArgs(argv).version) {
      void readLoftdCliVersion().then((version) => {
        process.stdout.write(`${version}\n`)
        process.exit(0)
      }, failStartup)
      return
    }
    if ((argv.includes('--help') || argv.includes('-h')) && parseArgs(argv).help) {
      void main(argv).catch(failStartup)
      return
    }
    assertLoftdServerRuntime()
    const flag = process.argv[2]
    if (LOFTD_NATIVE_PREFLIGHT_FLAGS.includes(flag ?? '') && process.argv.length === 3) {
      void evaluateLoftdNativePreflightReport()
        .then(({ status, reason }) => {
          const report = formatLoftdNativePreflightReport(status, reason)
          process.stdout.write(`${report}\n`, () => process.exit(0))
        })
        .catch(failStartup)
    } else if (
      (LOFTD_STARTUP_PREFLIGHT_FLAGS.includes(flag ?? '') && process.argv.length === 4) ||
      (LOFTD_PROFILE_PREFLIGHT_FLAGS.includes(flag ?? '') &&
        (process.argv.length === 4 || process.argv.length === 5))
    ) {
      void runLoftdProfilePreflight(process.argv[3], {
        nativeFeatures: LOFTD_PROFILE_PREFLIGHT_FLAGS.includes(flag ?? ''),
        servedUserDataPath: process.argv[4]
      })
        // The owner reads EOF; lingering native handles must not keep this probe alive.
        .then(() => process.stdout.write('', () => process.exit(0)))
        .catch(failStartup)
    } else {
      // Stdout is the readiness API; send incidental diagnostics to stderr.
      reserveServeStdoutForReadiness()
      void preflightBundledLoftdStartup()
        .then(async (qualified) => {
          onNodePtyLoadFailure(() => void discardBundledLoftdStartupQualification())
          // Probe before deferred node-pty loading can crash this process; skip when a slot already
          // qualified on this unchanged host or the Rust orca-terminal-host binary passes its probe.
          const rustPtyHost = qualified ? 'ready' : await probeRustPtyHostReadiness()
          if (
            runLoftdNativePreflightVerdict({ qualified: rustPtyHost === 'ready', rustPtyHost }) !==
            'ok'
          ) {
            forgetBundledLoftdStartupQualification()
          }
          return main()
        })
        .then(confirmBundledLoftdStartupQualified)
        .catch(failStartup)
    }
  } catch (error) {
    failStartup(error)
  }
}
