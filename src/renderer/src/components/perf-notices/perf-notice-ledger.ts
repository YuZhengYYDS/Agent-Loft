import {
  CHAT_HISTORY_PERF_NOTICE,
  type PerfNoticeId
} from '../../../../shared/perf-notices/perf-notice-settings'
import { LEGACY_CHAT_HISTORY_PERF_NOTICE } from '../../../../shared/legacy/orca-persisted-names'
import { STORAGE_PERF_NOTICES_V1 } from '../../../../shared/browser-storage/browser-storage-keys'

/** Rate limits only; Don't show again lives in settings so it follows the user across windows. */
type NoticeRecord = { lastShownAt: number; snoozedUntil: number }
type Ledger = { lastToastAt: number | null; notices: Partial<Record<PerfNoticeId, NoticeRecord>> }

const STORAGE_KEY = STORAGE_PERF_NOTICES_V1
const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE
const WEEK = 7 * DAY
const LAUNCH_QUIET_MS = 10 * MINUTE

/** Disk breaks work now: it skips the launch quiet period, and repeats and snoozes by the day. */
const URGENT: ReadonlySet<PerfNoticeId> = new Set(['disk-almost-full'])

/** One-shot suggestions never repeat once shown. */
const ONCE_ONLY: ReadonlySet<PerfNoticeId> = new Set([CHAT_HISTORY_PERF_NOTICE])

const launchedAt = Date.now()
// Why: if storage fails, this copy keeps snoozes and caps for the rest of the session.
let sessionLedger: Ledger = { lastToastAt: null, notices: {} }
// Why: after a failed write, storage holds an older ledger that must not overwrite newer state.
let storageFailed = false

function isLedger(value: unknown): value is Ledger {
  return (
    typeof value === 'object' &&
    value !== null &&
    'notices' in value &&
    typeof value.notices === 'object' &&
    value.notices !== null &&
    'lastToastAt' in value &&
    (value.lastToastAt === null || typeof value.lastToastAt === 'number')
  )
}

/** A 1.7.x ledger keys the chat-history notice by its old id; a shown one-shot stays shown. */
function withCurrentNoticeIds(ledger: Ledger): Ledger {
  const notices = ledger.notices as Record<string, NoticeRecord | undefined>
  const legacy = notices[LEGACY_CHAT_HISTORY_PERF_NOTICE]
  if (!legacy) {
    return ledger
  }
  const { [LEGACY_CHAT_HISTORY_PERF_NOTICE]: _legacy, ...rest } = notices
  return {
    ...ledger,
    notices: { [CHAT_HISTORY_PERF_NOTICE]: legacy, ...rest } as Ledger['notices']
  }
}

function read(): Ledger {
  if (storageFailed) {
    return sessionLedger
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    const parsed: unknown = raw ? JSON.parse(raw) : null
    if (isLedger(parsed)) {
      sessionLedger = withCurrentNoticeIds(parsed)
    }
  } catch {
    // Unreadable storage keeps the session copy.
  }
  return sessionLedger
}

function write(ledger: Ledger): void {
  sessionLedger = ledger
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(ledger))
    // Why: storage now holds this window's newest state, so other windows' writes count again.
    storageFailed = false
  } catch {
    storageFailed = true
  }
}

export function canShowPerfNotice(id: PerfNoticeId, now: number): boolean {
  const ledger = read()
  const record = ledger.notices[id]
  if (ONCE_ONLY.has(id) && record) {
    return false
  }
  if (record && now < record.snoozedUntil) {
    return false
  }
  if (!URGENT.has(id) && now - launchedAt < LAUNCH_QUIET_MS) {
    return false
  }
  if (ledger.lastToastAt !== null && now - ledger.lastToastAt < DAY) {
    return false
  }
  return !record || now - record.lastShownAt >= (URGENT.has(id) ? DAY : WEEK)
}

export function recordPerfNoticeShown(id: PerfNoticeId, now: number): void {
  const ledger = read()
  write({
    lastToastAt: now,
    notices: {
      ...ledger.notices,
      [id]: { lastShownAt: now, snoozedUntil: ledger.notices[id]?.snoozedUntil ?? 0 }
    }
  })
}

export function snoozePerfNotice(id: PerfNoticeId, now: number): void {
  const ledger = read()
  const record = ledger.notices[id]
  if (record) {
    write({
      ...ledger,
      notices: {
        ...ledger.notices,
        [id]: { ...record, snoozedUntil: now + (URGENT.has(id) ? DAY : WEEK) }
      }
    })
  }
}
