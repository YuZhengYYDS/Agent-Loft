/** Persist journal, fence, then profile flush before remote calls. Crashes may leave a non-authoritative stale journal; a fence without a journal requires destination evidence before release. */
import { randomUUID } from 'node:crypto'
import { getManagedLoftdFenceEnvironmentId } from '../../../shared/remote-runtime/ssh/managed-loftd-ssh-owner'
import type { LoftdMigrationBlocker } from '../../../shared/loftd-migration/loftd-migration-preflight'
import {
  LOFTD_MIGRATION_SOURCE_CUTOVER_VERSION,
  type LoftdMigrationSourceCutover
} from '../../../shared/loftd-migration/loftd-migration-source-cutover'
import type { SshTarget } from '../../../shared/remote-runtime/ssh/ssh-types'
import { assertLoftdMigrationRequestFits } from '../../managed-server/migration/catalog/loftd-migration-request-budget'
import { createLoftdMigrationManifest } from '../../persistence/migrating-loftd-catalog/source/catalog/loftd-migration-manifest-export'
import {
  findLoftdMigrationSourceCutoverForTarget,
  removeLoftdMigrationSourceCutover,
  writeLoftdMigrationSourceCutover
} from '../../persistence/migrating-loftd-catalog/cutover-journals/loftd-migration-cutover-journal'
import {
  confirmLoftdMigrationTerminalsUnderFence,
  type LoftdMigrationTerminalVerdict
} from './loftd-migration-terminal-gate'
import type { SshTargetLoftdClaims } from '../targets/ssh-target-loftd-claims'
import {
  isBlockingLoftdMigrationBlocker,
  preflightLoftdMigrationExport,
  type LoftdMigrationPreflightStore
} from '../targets/ssh-target-loftd-preflight'
import { loftdMigrationRefusalReason } from '../../managed-server/migration/cutover/loftd-migration-refusal-reason'
import {
  preservesLoftdMigrationBridgedPanes,
  type LoftdMigrationPaneLeasePredicate
} from './loftd-migration-bridged-panes'

export const LOFTD_MIGRATION_LEAVE_BEHIND_TERMINALS = 'loftd_migration_leave_behind_terminals'
export const ORCAD_MIGRATION_LEAVE_BEHIND_TERMINALS_REASON =
  'Move anyway needs every terminal on this host closed first, and Agent Loft could not confirm they all exited. Close them, or end them on the host, then connect again.'

export type LoftdMigrationFenceState =
  | { state: 'none' }
  | { state: 'fenced'; cutover: LoftdMigrationSourceCutover }
  /** Empty-host deploys record provisioning intent instead of a migration journal. */
  | { state: 'owned-by-deploy'; environmentId: string }
  /** Unexplained ownership requires recovery, never automatic release. */
  | { state: 'fenced-unverifiable'; environmentId: string }
  /** Stale journals grant no staging authority. */
  | { state: 'stale-journal'; cutover: LoftdMigrationSourceCutover }

/** Throws when the journal cannot be read: an unreadable record keeps the host fenced. */
export function resolveLoftdMigrationFence(
  userDataPath: string,
  target: SshTarget
): LoftdMigrationFenceState {
  const cutover = findLoftdMigrationSourceCutoverForTarget(userDataPath, target.id)
  const ownerEnvironmentId = getManagedLoftdFenceEnvironmentId(target)
  if (cutover) {
    return ownerEnvironmentId === cutover.destinationEnvironmentId &&
      target.generation === cutover.sshTargetGeneration
      ? { state: 'fenced', cutover }
      : { state: 'stale-journal', cutover }
  }
  if (!ownerEnvironmentId) {
    return { state: 'none' }
  }
  return target.loftdProvisioning
    ? { state: 'owned-by-deploy', environmentId: ownerEnvironmentId }
    : { state: 'fenced-unverifiable', environmentId: ownerEnvironmentId }
}

export type LoftdMigrationFenceResult =
  | { outcome: 'fenced'; cutover: LoftdMigrationSourceCutover; resumed: boolean }
  | {
      outcome: 'refused'
      verdict: 'live' | 'unverifiable'
      code: string
      reason: string
      blockers?: LoftdMigrationBlocker[]
    }

export async function fenceLoftdMigrationSource(args: {
  userDataPath: string
  store: LoftdMigrationPreflightStore
  claims: SshTargetLoftdClaims
  targetId: string
  destinationEnvironmentId: string
  destinationName: string
  terminalProof: LoftdMigrationTerminalVerdict
  isBridgedPaneLease?: LoftdMigrationPaneLeasePredicate
  now?: () => Date
  signal?: AbortSignal
}): Promise<LoftdMigrationFenceResult> {
  const target = args.store.getSshTarget(args.targetId)
  if (!target) {
    return refuse('unverifiable', 'loftd_migration_target_not_found', 'The SSH host is gone.')
  }
  const existing = resolveLoftdMigrationFence(args.userDataPath, target)
  if (existing.state === 'fenced') {
    return existing.cutover.destinationEnvironmentId === args.destinationEnvironmentId
      ? { outcome: 'fenced', cutover: existing.cutover, resumed: true }
      : refuse('live', 'loftd_migration_in_progress', 'Another migration holds this SSH host.')
  }
  if (existing.state !== 'none') {
    return refuse(
      'unverifiable',
      `loftd_migration_${existing.state.replaceAll('-', '_')}`,
      fenceStateReason(existing)
    )
  }
  const proof = args.terminalProof
  if (proof.verdict !== 'exited' && proof.verdict !== 'bridged') {
    return refuse(proof.verdict, 'loftd_migration_terminals', proof.reason)
  }
  const preflight = preflightLoftdMigrationExport(
    args.store,
    target.id,
    undefined,
    proof.verdict === 'bridged' ? proof.bridgedPtyIds : []
  )
  if (!preflight.claimable) {
    return {
      ...refuse(
        // Only a proven blocker reads live; one that is merely unanswered stays unverifiable.
        preflight.blockers
          .filter(isBlockingLoftdMigrationBlocker)
          .every((blocker) => blocker.category === 'live-or-unverifiable')
          ? 'unverifiable'
          : 'live',
        'loftd_migration_preflight_blocked',
        loftdMigrationRefusalReason(preflight.blockers)
      ),
      blockers: preflight.blockers
    }
  }
  const generation = args.claims.ensureGeneration(target.id)
  const now = (args.now ?? (() => new Date()))().toISOString()
  const manifest = createLoftdMigrationManifest(
    args.store,
    { ...target, generation },
    { migrationId: randomUUID(), destinationEnvironmentId: args.destinationEnvironmentId }
  )
  if (
    proof.verdict === 'bridged' &&
    target.managedServerLeaveBehind &&
    !preservesLoftdMigrationBridgedPanes(
      manifest.payload,
      args.store.getSshRemotePtyLeases(target.id),
      proof.bridgedPtyIds,
      args.isBridgedPaneLease
    )
  ) {
    return refuse(
      proof.relayVerdict,
      LOFTD_MIGRATION_LEAVE_BEHIND_TERMINALS,
      ORCAD_MIGRATION_LEAVE_BEHIND_TERMINALS_REASON
    )
  }
  // Reject before journaling so an unsendable manifest cannot pin the fence.
  assertLoftdMigrationRequestFits({ manifest })
  const cutover: LoftdMigrationSourceCutover = {
    version: LOFTD_MIGRATION_SOURCE_CUTOVER_VERSION,
    migrationId: manifest.migrationId,
    phase: 'source-fenced',
    startedAt: now,
    updatedAt: now,
    destinationEnvironmentId: args.destinationEnvironmentId,
    destinationName: args.destinationName,
    sshTargetId: target.id,
    sshTargetGeneration: generation,
    manifestSha256: manifest.manifestSha256,
    provenPtyIds: proof.verdict === 'exited' ? proof.provenPtyIds : [],
    ...(proof.verdict === 'bridged' ? { bridgedPtyIds: proof.bridgedPtyIds } : {}),
    // Capture before commit; this journaled export is the evidence of what the destination receives.
    manifest
  }
  writeLoftdMigrationSourceCutover(args.userDataPath, cutover)
  args.claims.fenceForMigration(target.id, args.destinationEnvironmentId, generation)
  await args.claims.flush(args.signal)
  // Recheck under fence for terminals started after the original proof.
  const underFence = confirmLoftdMigrationTerminalsUnderFence(
    args.store,
    target.id,
    args.terminalProof
  )
  if (underFence.verdict !== 'exited' && underFence.verdict !== 'bridged') {
    await releaseUnstagedFence(args, cutover)
    return refuse(underFence.verdict, 'loftd_migration_terminals', underFence.reason)
  }
  return { outcome: 'fenced', cutover, resumed: false }
}

type FenceReleaseArgs = { userDataPath: string; claims: SshTargetLoftdClaims; signal?: AbortSignal }

async function releaseUnstagedFence(
  args: FenceReleaseArgs,
  cutover: LoftdMigrationSourceCutover
): Promise<void> {
  if (cutover.phase !== 'source-fenced') {
    throw new Error('loftd_migration_fence_release_after_stage')
  }
  await releaseLoftdMigrationFence(args, cutover)
}

/** Drop owner before journal so an interrupted release leaves a harmless stale journal, never unexplained ownership. */
export async function releaseLoftdMigrationFence(
  args: FenceReleaseArgs,
  cutover: LoftdMigrationSourceCutover
): Promise<void> {
  args.claims.release(cutover.sshTargetId, cutover.destinationEnvironmentId)
  await args.claims.flush(args.signal)
  removeLoftdMigrationSourceCutover(args.userDataPath, cutover.migrationId)
}

/** Unregistered destinations could stage nothing; registered destinations must prove durable abort instead. */
export async function releaseUndeployedMigrationFence(args: {
  userDataPath: string
  claims: SshTargetLoftdClaims
  targetId: string
  isDestinationRegistered: (environmentId: string) => boolean | Promise<boolean>
  signal?: AbortSignal
}): Promise<'released' | 'none'> {
  const cutover = findLoftdMigrationSourceCutoverForTarget(args.userDataPath, args.targetId)
  if (!cutover) {
    return 'none'
  }
  if (await args.isDestinationRegistered(cutover.destinationEnvironmentId)) {
    throw new Error('loftd_migration_destination_registered')
  }
  await releaseUnstagedFence(args, cutover)
  return 'released'
}

function fenceStateReason(state: LoftdMigrationFenceState): string {
  switch (state.state) {
    case 'owned-by-deploy':
      return 'Agent Loft already runs on this SSH host.'
    case 'fenced-unverifiable':
      return 'This SSH host is held for a migration whose record is missing. Recover it from this host’s Agent Loft server first.'
    case 'stale-journal':
      return 'A migration record names this SSH host but its fence is gone. Resolve that migration first.'
    case 'fenced':
    case 'none':
      return 'This SSH host is not in a state a migration can start from.'
  }
}

function refuse(
  verdict: 'live' | 'unverifiable',
  code: string,
  reason: string
): Extract<LoftdMigrationFenceResult, { outcome: 'refused' }> {
  return { outcome: 'refused', verdict, code, reason }
}
