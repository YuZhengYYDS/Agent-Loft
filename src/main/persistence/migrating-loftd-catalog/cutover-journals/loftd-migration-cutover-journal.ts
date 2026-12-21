/** Persist journals in owner-only profile sidecars: older profile schemas drop unknown fields but retain fences, so an in-profile journal could vanish on downgrade. Unreadable journals fail closed. */
import { PROFILE_FILE_NAMES } from '../../../../shared/loft-persisted-names'
import {
  MAX_LOFTD_MIGRATION_SOURCE_CUTOVERS,
  isRetainedLoftdMigrationSourceCutover,
  parseLoftdMigrationSourceCutover,
  type LoftdMigrationSourceCutover
} from '../../../../shared/loftd-migration/loftd-migration-source-cutover'
import {
  createMigrationJournalDirectory,
  orderMigrationJournalChain
} from './migration-journal-directory'

class LoftdMigrationCutoverJournalUnreadableError extends Error {
  constructor(detail: string) {
    super(`The migration journal cannot be read, so the SSH host stays fenced: ${detail}`)
    this.name = 'OrcadMigrationCutoverJournalUnreadableError'
  }
}

type JournalChangeListener = (userDataPath: string) => void
let journalChangeListener: JournalChangeListener | null = null

export function setLoftdMigrationJournalChangeListener(
  listener: JournalChangeListener | null
): void {
  journalChangeListener = listener
}

const journals = createMigrationJournalDirectory({
  directoryName: PROFILE_FILE_NAMES.loftdMigrationCutovers,
  // A manifest carries catalog rows and dormant session state, never scrollback bytes.
  maxFileBytes: 16 * 1024 * 1024,
  parse: parseLoftdMigrationSourceCutover,
  unreadable: (detail) => new LoftdMigrationCutoverJournalUnreadableError(detail),
  onChange: (userDataPath) => journalChangeListener?.(userDataPath)
})

export function loftdMigrationCutoverJournalDirectory(userDataPath: string): string {
  return journals.directory(userDataPath)
}

/** Never skip an unreadable or untrusted journal. */
export function listLoftdMigrationSourceCutovers(
  userDataPath: string
): LoftdMigrationSourceCutover[] {
  return journals.list(userDataPath)
}

export function findLoftdMigrationSourceCutoverForTarget(
  userDataPath: string,
  sshTargetId: string
): LoftdMigrationSourceCutover | null {
  const chain = listLoftdMigrationCutoverChainForTarget(userDataPath, sshTargetId)
  return chain.at(-1) ?? null
}

/** Oldest first; throws unless the target's journals form one chain of delta moves. */
export function listLoftdMigrationCutoverChainForTarget(
  userDataPath: string,
  sshTargetId: string
): LoftdMigrationSourceCutover[] {
  const matches = listLoftdMigrationSourceCutovers(userDataPath).filter(
    (cutover) => cutover.sshTargetId === sshTargetId
  )
  return orderMigrationJournalChain(
    matches,
    (detail) => new LoftdMigrationCutoverJournalUnreadableError(detail),
    `SSH target ${sshTargetId}`
  )
}

/** Flush before returning so later fence writes always have a durable journal. */
export function writeLoftdMigrationSourceCutover(
  userDataPath: string,
  cutover: LoftdMigrationSourceCutover
): void {
  const parsed = parseLoftdMigrationSourceCutover(cutover)
  const existing = listLoftdMigrationSourceCutovers(userDataPath)
  // Finished retained cutovers can wait two releases; only in-flight journals count toward the bound.
  const inFlight = existing.filter(
    (entry) => entry.phase !== 'source-retired' && !isRetainedLoftdMigrationSourceCutover(entry)
  )
  if (
    !existing.some((entry) => entry.migrationId === parsed.migrationId) &&
    inFlight.length >= MAX_LOFTD_MIGRATION_SOURCE_CUTOVERS
  ) {
    throw new Error('loftd_migration_cutover_capacity_exceeded')
  }
  journals.write(userDataPath, parsed)
}

export function removeLoftdMigrationSourceCutover(userDataPath: string, migrationId: string): void {
  journals.remove(userDataPath, migrationId)
}

export function removeLoftdMigrationJournalsForDestination(
  userDataPath: string,
  sshTargetId: string,
  environmentId: string
): void {
  for (const cutover of listLoftdMigrationSourceCutovers(userDataPath)) {
    if (cutover.sshTargetId === sshTargetId && cutover.destinationEnvironmentId === environmentId) {
      removeLoftdMigrationSourceCutover(userDataPath, cutover.migrationId)
    }
  }
}
