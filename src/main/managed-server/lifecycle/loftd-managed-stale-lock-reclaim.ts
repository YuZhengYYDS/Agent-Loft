// Let the active slot gather lock evidence and apply nonce-pinned confirmation; clients only relay it.
import { z } from 'zod'
import { lazyZodSchema } from '../../../shared/schema/lazy-zod-schema'
import { quotePosixShell } from '../../../shared/shell/launch/shell-argument-quoting'
import {
  ORCAD_RECLAIM_STALE_LOCK_FLAG,
  ORCAD_STALE_LOCK_DATA_ROOT_FLAG,
  ORCAD_STALE_LOCK_EXPECT_NONCE_FLAG
} from '../../../shared/remote-runtime/loftd-lifecycle/loftd-stale-lock-reclaim'
import type {
  LoftdManagedStaleLockReclaimRequest,
  LoftdManagedStaleLockReclaimResult
} from '../../../shared/remote-runtime/loftd-lifecycle/loftd-managed-runtime'
import {
  LEGACY_LOFTD_SLOT_ENTRY_NAMES,
  LOFTD_SLOT_ENTRY_NAMES
} from '../../../shared/remote-runtime/loftd-distribution/loftd-slot-entry-names'
import { withLoftdActivationLock } from '../activation/loftd-activation-lock'
import { readLoftdActivationRecord } from '../activation/loftd-activation-record-store'
import { followLaunchedServerPort, withManagedLoftdLifecycle } from './loftd-managed-lifecycle'
import { managedLoftdSlot, resolveLinkedLoftdContext } from './loftd-managed-runtime-context'
import { selectLoftdSlotRuntimeCommand } from '../install/loftd-remote-runtime'
import { execLoftdRemote } from '../install/loftd-remote-runtime-control'
import { loftdSlotDir, type LoftdSlotOptions } from '../activation/loftd-recovery-slot'
import { joinRemotePath } from '../../ssh/remote-host/ssh-remote-platform'
import { isSshCommandExitError } from '../../ssh/remote-exec/remote-exec-command'
import { wakeStoppedManagedLoftd } from './loftd-managed-wake'
import { ORCAD_LOCK_FILE_NAME } from '../../loftd/instance-lock/loftd-instance-lock'
import { MAX_LOFTD_LOCK_BYTES } from '../../loftd/instance-lock/loftd-instance-lock-reclaim'
import { readLoftdRemoteInstanceLock } from '../install/loftd-remote-record-file'
import { errorMessage } from '../../../shared/errors/error-message'
import { translateMain } from '../../i18n/main-i18n'

const ReclaimStatusSchema = lazyZodSchema(() =>
  z.enum(['none', 'eligible', 'refused', 'reclaimed'])
)

// Unknown newer statuses map to no-answer rather than failing reply parsing.
const ReclaimAnswerSchema = lazyZodSchema(() =>
  z.object({
    status: z.string(),
    lockPath: z.string(),
    message: z.string(),
    evidence: z
      .object({
        pid: z.number(),
        host: z.string(),
        bootId: z.string(),
        currentBootId: z.string(),
        ageMinutes: z.number(),
        nonce: z.string().optional()
      })
      .optional()
  })
)

const RECLAIM_UNSUPPORTED_SENTINEL = 'AGENT_LOFT_STALE_LOCK_RECLAIM_UNSUPPORTED'
const RECLAIM_UNPINNED_SENTINEL = 'AGENT_LOFT_STALE_LOCK_RECLAIM_UNPINNED'

type ReclaimAnswer = Omit<z.infer<typeof ReclaimAnswerSchema>, 'status'> & {
  status: z.infer<typeof ReclaimStatusSchema>
}

type SlotReclaim =
  | { status: 'answered'; answer: ReclaimAnswer }
  /** Slots without nonce pinning require manual reclamation. */
  | { status: 'unsupported' | 'unpinned' | 'no-answer' | 'busy'; message: string }

export async function runManagedLoftdStaleLockReclaim(
  userDataPath: string,
  selector: string,
  request: LoftdManagedStaleLockReclaimRequest
): Promise<LoftdManagedStaleLockReclaimResult> {
  return await withManagedLoftdLifecycle(
    userDataPath,
    selector,
    async ({ environment, deployment }) => {
      const context = await resolveLinkedLoftdContext(environment, deployment)
      if (context.host.os !== 'linux') {
        return unsupported(
          translateMain(
            'settings.recoverServer.errors.noStaleLockRecovery',
            'This host’s Agent Loft server has no stale-lock recovery.'
          )
        )
      }
      const slot = managedLoftdSlot(context, deployment.remotePort)
      // Serialize reclamation with launch so wake cannot race lock removal.
      const ran = await withLoftdActivationLock(
        slot,
        () => runOnActiveSlot(slot, request),
        (): SlotReclaim => ({
          status: 'busy',
          message: translateMain(
            'settings.recoverServer.errors.busy',
            'An update, rollback or recovery holds this host; try again when it finishes.'
          )
        })
      )
      if (ran.status === 'unsupported') {
        const { lockPath } = await readLoftdRemoteInstanceLock(
          slot,
          slot.userDataDir,
          MAX_LOFTD_LOCK_BYTES
        ).catch(() => ({
          lockPath: joinRemotePath(slot.host, slot.userDataDir, ORCAD_LOCK_FILE_NAME)
        }))
        return { status: 'unsupported', message: ran.message, lockPath }
      }
      if (ran.status === 'unpinned') {
        return { status: 'unsupported', message: ran.message, reclaimWithoutPin: true }
      }
      if (ran.status !== 'answered') {
        return { status: ran.status, message: ran.message }
      }
      const { answer } = ran
      if (answer.status !== 'reclaimed') {
        return { ...answer, status: answer.status }
      }
      const reclaimed = {
        status: 'reclaimed',
        environmentId: environment.id,
        message: answer.message,
        lockPath: answer.lockPath,
        ...(answer.evidence ? { evidence: answer.evidence } : {})
      } as const
      const notRestarted = await restartAfterReclaim(userDataPath, environment.id, slot)
      return notRestarted ? { ...reclaimed, notRestarted } : reclaimed
    }
  )
}

/** Preserve successful reclamation even if restart fails; return the restart warning. */
async function restartAfterReclaim(
  userDataPath: string,
  environmentId: string,
  slot: LoftdSlotOptions
): Promise<string | null> {
  try {
    const wake = await wakeStoppedManagedLoftd(slot)
    if (wake.outcome !== 'started' && wake.outcome !== 'serving') {
      return wake.outcome === 'recovery-refused'
        ? wake.reason
        : translateMain(
            'settings.recoverServer.errors.clearedButDidNotStartOutcome',
            'The lock was cleared, but this host’s Agent Loft server did not start ({{outcome}}); reconnect to start it.',
            { outcome: wake.outcome }
          )
    }
    await followLaunchedServerPort(userDataPath, environmentId)
    return null
  } catch (error) {
    // Still return a result so callers can reconnect and clear stale notes.
    return translateMain(
      'settings.recoverServer.errors.clearedButDidNotStartDetail',
      'The lock was cleared, but this host’s Agent Loft server did not start: {{detail}}',
      { detail: errorMessage(error) }
    )
  }
}

async function runOnActiveSlot(
  slot: LoftdSlotOptions,
  request: LoftdManagedStaleLockReclaimRequest
): Promise<SlotReclaim> {
  // Another client may change the active slot while this one waits for the lock.
  const active = (await readLoftdActivationRecord(slot)).active
  if (!active) {
    return {
      status: 'unsupported',
      message: translateMain(
        'settings.recoverServer.errors.noActivatedServer',
        'This host has no activated Agent Loft server.'
      )
    }
  }
  const slotDir = loftdSlotDir(slot, active)
  const standalone = joinRemotePath(slot.host, slotDir, 'orcad')
  const inSlot = (name: string): string => quotePosixShell(joinRemotePath(slot.host, slotDir, name))
  // A 1.7.x slot keeps its own entry names.
  const pick =
    `loftd_re=${inSlot(LOFTD_SLOT_ENTRY_NAMES.launcher)}; loftd_rb=${inSlot(LOFTD_SLOT_ENTRY_NAMES.server)}; ` +
    `[ -f "$loftd_rb" ] || { loftd_re=${inSlot(LEGACY_LOFTD_SLOT_ENTRY_NAMES.launcher)}; ` +
    `loftd_rb=${inSlot(LEGACY_LOFTD_SLOT_ENTRY_NAMES.server)}; }; `
  const confirm = request.yes
    ? ` ${ORCAD_STALE_LOCK_EXPECT_NONCE_FLAG} ${quotePosixShell(request.expectNonce)} --yes`
    : ''
  // Check support first: old slots might start serving or reclaim an unapproved replacement lock.
  const command =
    `${pick}if [ -x ${quotePosixShell(standalone)} ]; then ` +
    `unset BUN_BE_BUN BUN_OPTIONS; ` +
    `${quotePosixShell(standalone)} ${ORCAD_RECLAIM_STALE_LOCK_FLAG} ` +
    `${ORCAD_STALE_LOCK_DATA_ROOT_FLAG} ${quotePosixShell(slot.userDataDir)} --json${confirm}; ` +
    `elif grep -qF -- ${quotePosixShell(ORCAD_STALE_LOCK_EXPECT_NONCE_FLAG)} "$loftd_rb" 2>/dev/null; then ` +
    `${selectLoftdSlotRuntimeCommand(slot.host, slotDir, '')} && ` +
    `"$loftd_runtime" "$loftd_re" ${ORCAD_RECLAIM_STALE_LOCK_FLAG} ` +
    `${ORCAD_STALE_LOCK_DATA_ROOT_FLAG} ${quotePosixShell(slot.userDataDir)} --json${confirm}; ` +
    `elif grep -qF -- ${quotePosixShell(ORCAD_RECLAIM_STALE_LOCK_FLAG)} "$loftd_rb" 2>/dev/null; then ` +
    `echo ${RECLAIM_UNPINNED_SENTINEL}; else echo ${RECLAIM_UNSUPPORTED_SENTINEL}; fi`
  let output: string
  try {
    output = await execLoftdRemote(slot, command)
  } catch (error) {
    // Non-reclaimed outcomes exit nonzero but still print structured replies.
    if (!isSshCommandExitError(error)) {
      throw error
    }
    output = error.stdout
  }
  const lines = output.split('\n').map((line) => line.trim())
  if (lines.includes(RECLAIM_UNSUPPORTED_SENTINEL)) {
    return unsupported(
      translateMain(
        'settings.recoverServer.errors.predatesRecovery',
        'This host’s Agent Loft server predates the stale-lock recovery.'
      )
    )
  }
  if (lines.includes(RECLAIM_UNPINNED_SENTINEL)) {
    return {
      status: 'unpinned',
      message: translateMain(
        'settings.recoverServer.errors.serverTooOld',
        'This host’s Agent Loft server is too old for Agent Loft to clear the lock from here.'
      )
    }
  }
  const answer = parseReclaimAnswer(output)
  return answer
    ? { status: 'answered', answer }
    : {
        status: 'no-answer',
        message: translateMain(
          'settings.recoverServer.errors.unreadableAnswer',
          'This host’s Agent Loft server gave no answer Agent Loft understands to the stale-lock check.'
        )
      }
}

function parseReclaimAnswer(output: string): ReclaimAnswer | null {
  const line = output
    .trim()
    .split('\n')
    .findLast((candidate) => candidate.trim().startsWith('{'))
  if (!line) {
    return null
  }
  try {
    const parsed = ReclaimAnswerSchema.safeParse(JSON.parse(line))
    const status = ReclaimStatusSchema.safeParse(parsed.data?.status)
    return parsed.success && status.success ? { ...parsed.data, status: status.data } : null
  } catch {
    return null
  }
}

function unsupported(message: string): { status: 'unsupported'; message: string } {
  return { status: 'unsupported', message }
}
