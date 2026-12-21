import {
  LEGACY_LOFTD_ARGS_FLAG,
  LEGACY_LOFTD_LAUNCH_REPORT_MARKER
} from '../../legacy/orca-persisted-names'

/** Share flags between main launch scripts and Windows relay/orcad one-shot modes that escape the SSH job; separators/report markers remain program-specific. */

export const WINDOWS_BREAKAWAY_LAUNCH_FLAG = '--windows-breakaway-launch'
export const WINDOWS_BREAKAWAY_STDOUT_FLAG = '--stdout-file'
export const WINDOWS_BREAKAWAY_STDERR_FLAG = '--stderr-file'
/** Optional: where to record the launched PID and its creation time as JSON. */
export const WINDOWS_BREAKAWAY_PROCESS_FILE_FLAG = '--process-file'
/** Optional, valueless: keep the previous run's stderr as `<file>.1`; the addon truncates the file. */
export const WINDOWS_BREAKAWAY_STDERR_KEEP_PREVIOUS_FLAG = '--stderr-keep-previous'
/** Repeatable `NAME=VALUE` the launched process inherits; argv is the only channel both SSH shells share. */
export const WINDOWS_BREAKAWAY_ENV_FLAG = '--env'

export type WindowsBreakawayLaunchContract = {
  /** Everything after it is the program's own argv. Not `--`: Windows PowerShell may consume that. */
  argsFlag: string
  /** Spellings a pre-1.8.0 caller may still send; the launcher accepts them next to `argsFlag`. */
  legacyArgsFlags?: readonly string[]
  /** The launcher's one report line starts with this, followed by a JSON object. */
  reportMarker: string
  /** Report marker of a 1.7.x peer; the launcher prints a line for it too and the parser reads it. */
  legacyReportMarker?: string
}

export const LOFTD_WINDOWS_BREAKAWAY_CONTRACT: WindowsBreakawayLaunchContract = {
  argsFlag: '--loftd-args',
  legacyArgsFlags: [LEGACY_LOFTD_ARGS_FLAG],
  reportMarker: 'AGENT_LOFT_LOFTD_LAUNCH',
  legacyReportMarker: LEGACY_LOFTD_LAUNCH_REPORT_MARKER
}

/** Unavailable means missing/old addon or denied breakaway; legacy relay scripts may fall back to WMI, while orcad refuses. */
export const WINDOWS_BREAKAWAY_EXIT_CODES = {
  launched: 0,
  failed: 1,
  unavailable: 3
} as const

export type WindowsBreakawayLaunchReport =
  | { method: 'breakaway'; pid: number; inJob: boolean; creationTimeMs?: number }
  | { method: 'wmi' }
  | { method: 'unavailable'; reason: string; step?: string; code?: number }
  | { method: 'failed'; reason: string; step?: string; code?: number }

/** The last report line in `output`, or null when none parses. */
export function parseWindowsBreakawayLaunchReport(
  contract: WindowsBreakawayLaunchContract,
  output: string
): WindowsBreakawayLaunchReport | null {
  const markers = [contract.reportMarker, contract.legacyReportMarker ?? contract.reportMarker]
  const last = output.split(/\r?\n/u).findLast((line) => markers.some((m) => line.startsWith(m)))
  const marker = markers.find((m) => last?.startsWith(m))
  if (!last || !marker) {
    return null
  }
  try {
    const parsed: unknown = JSON.parse(last.slice(marker.length).trim())
    if (!parsed || typeof parsed !== 'object' || !('method' in parsed)) {
      return null
    }
    const record = Object.fromEntries(Object.entries(parsed))
    switch (record.method) {
      case 'breakaway':
        return typeof record.pid === 'number'
          ? {
              method: 'breakaway',
              pid: record.pid,
              inJob: record.inJob === true,
              ...(typeof record.creationTimeMs === 'number'
                ? { creationTimeMs: record.creationTimeMs }
                : {})
            }
          : null
      case 'wmi':
        return { method: 'wmi' }
      case 'unavailable':
      case 'failed':
        return {
          method: record.method,
          reason: typeof record.reason === 'string' ? record.reason : 'unknown',
          ...(typeof record.step === 'string' ? { step: record.step } : {}),
          ...(typeof record.code === 'number' ? { code: record.code } : {})
        }
      default:
        return null
    }
  } catch {
    return null
  }
}

export function formatWindowsBreakawayLaunchReport(
  contract: WindowsBreakawayLaunchContract,
  report: WindowsBreakawayLaunchReport
): string {
  const json = JSON.stringify(report)
  return [contract.reportMarker, contract.legacyReportMarker]
    .filter((marker) => marker !== undefined)
    .map((marker) => `${marker} ${json}`)
    .join('\n')
}
