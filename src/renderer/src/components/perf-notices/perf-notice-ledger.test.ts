// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest'
import { canShowPerfNotice, recordPerfNoticeShown } from './perf-notice-ledger'
import { STORAGE_PERF_NOTICES_V1 } from '../../../../shared/browser-storage/browser-storage-keys'
import { LEGACY_CHAT_HISTORY_PERF_NOTICE } from '../../../../shared/legacy/orca-persisted-names'

const DAY = 24 * 60 * 60_000
// Fixed timestamp well past module load's launch quiet window (year 2033).
const AFTER_QUIET = 2_000_000_000_000

describe('perf-notice-ledger once-only notices', () => {
  afterEach(() => {
    window.localStorage.clear()
  })

  it('shows the chat-history notice at most once across windows and weeks', () => {
    expect(canShowPerfNotice('loft-chat-history', AFTER_QUIET)).toBe(true)

    recordPerfNoticeShown('loft-chat-history', AFTER_QUIET)
    expect(canShowPerfNotice('loft-chat-history', AFTER_QUIET + 30 * DAY)).toBe(false)
    // Repeating notices still recover after a week.
    expect(canShowPerfNotice('hidden-browser-tabs', AFTER_QUIET + 8 * DAY)).toBe(true)
  })

  it('keeps a notice 1.7.x already showed shown', () => {
    const shown = { lastShownAt: AFTER_QUIET, snoozedUntil: 0 }
    window.localStorage.setItem(
      STORAGE_PERF_NOTICES_V1,
      JSON.stringify({ lastToastAt: null, notices: { [LEGACY_CHAT_HISTORY_PERF_NOTICE]: shown } })
    )
    expect(canShowPerfNotice('loft-chat-history', AFTER_QUIET + 30 * DAY)).toBe(false)
  })
})
