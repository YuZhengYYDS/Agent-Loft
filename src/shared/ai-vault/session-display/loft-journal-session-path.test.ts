import { describe, expect, it } from 'vitest'
import { LEGACY_JOURNAL_SESSION_MARKER } from '../../legacy/orca-persisted-names'
import {
  buildLoftJournalSessionPath,
  splitLoftJournalSessionPath
} from './loft-journal-session-path'

describe('journal session paths', () => {
  it('writes the new marker and reads both', () => {
    const built = buildLoftJournalSessionPath('/data/agent-sessions.sqlite', 's1')
    expect(built).toBe('/data/agent-sessions.sqlite#loft-journal:s1')
    expect(splitLoftJournalSessionPath(built)).toEqual({
      dbPath: '/data/agent-sessions.sqlite',
      loftSessionId: 's1'
    })
    expect(
      splitLoftJournalSessionPath(`/data/agent-sessions.sqlite${LEGACY_JOURNAL_SESSION_MARKER}s2`)
    ).toEqual({ dbPath: '/data/agent-sessions.sqlite', loftSessionId: 's2' })
    expect(splitLoftJournalSessionPath('/data/agent-sessions.sqlite')).toBeNull()
  })
})
