import {
  LEGACY_WSL_CODEX_ACCOUNTS_MARKER,
  LEGACY_WSL_DATA_DIR
} from '../../shared/legacy/orca-persisted-names'
import {
  LOFT_WSL_CODEX_ACCOUNTS_MARKER,
  LOFT_WSL_DATA_DIR
} from '../../shared/loft-persisted-names'

/** The guest data folder a Codex account home sits in: 1.8.0's, or 1.7.x's until it moves. */
export function wslCodexAccountsDataDir(linuxPath: string): string | null {
  if (linuxPath.includes(LOFT_WSL_CODEX_ACCOUNTS_MARKER)) {
    return LOFT_WSL_DATA_DIR
  }
  return linuxPath.includes(LEGACY_WSL_CODEX_ACCOUNTS_MARKER) ? LEGACY_WSL_DATA_DIR : null
}

export function wslCodexAccountsMarkerIndex(linuxPath: string): number {
  const index = linuxPath.indexOf(LOFT_WSL_CODEX_ACCOUNTS_MARKER)
  return index === -1 ? linuxPath.indexOf(LEGACY_WSL_CODEX_ACCOUNTS_MARKER) : index
}

const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
// One whole path segment run, in Linux (`/`) or UNC (`\`) form.
const LEGACY_SEGMENTS = LEGACY_WSL_DATA_DIR.split('/').map(escapeRegExp)
const LEGACY_IN_PATH = new RegExp(
  `(^|[/\\\\])${LEGACY_SEGMENTS.join('([/\\\\])')}(?=$|[/\\\\])`,
  'u'
)

/** A stored guest path (Linux or `\\wsl$` UNC) under the 1.7.x folder, at its 1.8.0 place; else null. */
export function movedWslDataDirPath(path: string): string | null {
  const match = LEGACY_IN_PATH.exec(path)
  if (!match) {
    return null
  }
  const separators = match.slice(2)
  const segments = LOFT_WSL_DATA_DIR.split('/')
  const moved = segments
    .map((segment, index) => (index === 0 ? segment : `${separators[index - 1]}${segment}`))
    .join('')
  return `${path.slice(0, match.index)}${match[1]}${moved}${path.slice(match.index + match[0].length)}`
}
