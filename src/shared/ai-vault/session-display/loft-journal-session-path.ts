import { LEGACY_JOURNAL_SESSION_MARKER } from '../../legacy/orca-persisted-names'
import { LOFT_JOURNAL_SESSION_MARKER } from '../../loft-persisted-names'

export function buildLoftJournalSessionPath(dbPath: string, loftSessionId: string): string {
  return `${dbPath}${LOFT_JOURNAL_SESSION_MARKER}${loftSessionId}`
}

export function splitLoftJournalSessionPath(
  filePath: string
): { dbPath: string; loftSessionId: string } | null {
  const marker = [LOFT_JOURNAL_SESSION_MARKER, LEGACY_JOURNAL_SESSION_MARKER]
    .map((candidate) => ({ candidate, index: filePath.lastIndexOf(candidate) }))
    .sort((left, right) => right.index - left.index)[0]!
  const index = marker.index
  if (index <= 0) {
    return null
  }
  const dbPath = filePath.slice(0, index)
  const loftSessionId = filePath.slice(index + marker.candidate.length)
  if (
    !loftSessionId ||
    loftSessionId.includes('/') ||
    loftSessionId.includes('\\') ||
    loftSessionId.includes('#')
  ) {
    return null
  }
  return { dbPath, loftSessionId }
}

export function isLoftJournalSessionPath(filePath: string): boolean {
  return splitLoftJournalSessionPath(filePath) !== null
}
