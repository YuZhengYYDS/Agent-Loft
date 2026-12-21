const LOFT_JOURNAL_SESSION_MARKER = '#orca-journal:'

export function buildLoftJournalSessionPath(dbPath: string, loftSessionId: string): string {
  return `${dbPath}${LOFT_JOURNAL_SESSION_MARKER}${loftSessionId}`
}

export function splitLoftJournalSessionPath(
  filePath: string
): { dbPath: string; loftSessionId: string } | null {
  const index = filePath.lastIndexOf(LOFT_JOURNAL_SESSION_MARKER)
  if (index <= 0) {
    return null
  }
  const dbPath = filePath.slice(0, index)
  const loftSessionId = filePath.slice(index + LOFT_JOURNAL_SESSION_MARKER.length)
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
