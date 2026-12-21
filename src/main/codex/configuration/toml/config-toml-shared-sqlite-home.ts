import {
  createTomlLineScanState,
  getTomlTableHeader,
  isTomlStructuralLine,
  parseTomlSingleLineStringValue,
  updateTomlLineScanState
} from './config-toml-line-scan'
import {
  LEGACY_CODEX_CONFIG_MARKER_OWNER,
  LEGACY_CODEX_SHARED_SQLITE_HOME_MARKER
} from '../../../../shared/legacy/orca-persisted-names'

// An account home's databases live with the shared history store; the line is Agent Loft's, per home.
export const CODEX_SHARED_SQLITE_HOME_MARKER = '# agent-loft: Codex history shared across accounts'
const SQLITE_HOME_MARKERS = [
  CODEX_SHARED_SQLITE_HOME_MARKER,
  LEGACY_CODEX_SHARED_SQLITE_HOME_MARKER
]
const endsWithSqliteHomeMarker = (line: string): boolean =>
  SQLITE_HOME_MARKERS.some((marker) => line.trimEnd().endsWith(marker))

/** Remove Agent Loft's line so it never reaches the user's own ~/.codex config. */
export function stripCodexSharedSqliteHome(config: string): string {
  if (!SQLITE_HOME_MARKERS.some((marker) => config.includes(marker))) {
    return config
  }
  let scan = createTomlLineScanState()
  const kept: string[] = []
  for (const line of config.split('\n')) {
    const structural = isTomlStructuralLine(scan)
    scan = updateTomlLineScanState(scan, line)
    if (structural && endsWithSqliteHomeMarker(line)) {
      continue
    }
    kept.push(line)
  }
  return kept.join('\n')
}

const SQLITE_HOME_LINE = new RegExp(
  `^sqlite_home = (".*") # (?:agent-loft|${LEGACY_CODEX_CONFIG_MARKER_OWNER}): `
)

/** The store path in Agent Loft's own line, or null when the config has none. */
export function readCodexSharedSqliteHome(config: string): string | null {
  const line = findTopLevelSqliteHomeLine(config)
  if (line) {
    const match = SQLITE_HOME_LINE.exec(line.trimEnd())
    if (match && endsWithSqliteHomeMarker(line)) {
      try {
        const value: unknown = JSON.parse(match[1])
        return typeof value === 'string' ? value : null
      } catch {
        return null
      }
    }
  }
  return null
}

function isTopLevelSqliteHomeLine(line: string): boolean {
  if (/^\s*sqlite_home\s*=/.test(line)) {
    return true
  }
  const key = parseTomlSingleLineStringValue(line, 0)
  return key?.value === 'sqlite_home' && /^\s*=/.test(line.slice(key.end))
}

/** The top-level sqlite_home line (the user's or Agent Loft's), or null when the config has none. */
function findTopLevelSqliteHomeLine(config: string): string | null {
  let scan = createTomlLineScanState()
  for (const line of config.split('\n')) {
    const structural = isTomlStructuralLine(scan)
    scan = updateTomlLineScanState(scan, line)
    if (!structural) {
      continue
    }
    if (getTomlTableHeader(line)) {
      return null
    }
    if (isTopLevelSqliteHomeLine(line)) {
      return line
    }
  }
  return null
}

function hasTopLevelSqliteHome(config: string): boolean {
  return findTopLevelSqliteHomeLine(config) !== null
}

/** True when top-level config sets `sqlite_home` (even if multiline or unparsable). */
export function hasCodexSqliteHomeConfig(config: string): boolean {
  return findTopLevelSqliteHomeLine(config) !== null
}

/** Where a home's config puts Codex's databases, from a single-line string value. */
export function readCodexConfiguredSqliteHome(config: string): string | null {
  const line = findTopLevelSqliteHomeLine(config)
  if (!line) {
    return null
  }
  const key = parseTomlSingleLineStringValue(line, 0)
  const eq = line.indexOf('=', key ? key.end : 0)
  return (eq !== -1 && parseTomlSingleLineStringValue(line, eq + 1)?.value) || null
}

/** Points Codex's databases at `sqliteHome` unless the user's own config sets one; null removes Agent Loft's line. */
export function applyCodexSharedSqliteHome(config: string, sqliteHome: string | null): string {
  const stripped = stripCodexSharedSqliteHome(config)
  if (sqliteHome === null || hasTopLevelSqliteHome(stripped)) {
    return stripped
  }
  const newline = stripped.includes('\r\n') ? '\r\n' : '\n'
  // Top-level keys must precede every table.
  return `sqlite_home = ${JSON.stringify(sqliteHome)} ${CODEX_SHARED_SQLITE_HOME_MARKER}${newline}${stripped}`
}
