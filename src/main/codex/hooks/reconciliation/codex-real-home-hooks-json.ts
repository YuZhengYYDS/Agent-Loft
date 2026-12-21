import { mkdirSync, renameSync, rmSync } from 'node:fs'
import {
  observedExistsSync as existsSync,
  readObservedFileSync as readFileSync
} from '../../../filesystem/file-content-observation'
import { join } from 'node:path'
import { writeFileAtomically } from '../../../filesystem/atomic-file-publication'
import type { HooksConfig } from '../../../agent-hooks/installation/configuration/hook-config-schema'
import { resolveHooksJsonWritePath } from '../../../agent-hooks/installation/configuration/hook-config-write-path'
import {
  isPlainObject,
  readHooksJsonWithRaw
} from '../../../agent-hooks/installation/configuration/hooks-json-read'
import { getSystemCodexHomePath } from '../../configuration/homes/codex-home-paths'
import '../../trust/toml/config-toml-trust'
import {
  getExplicitHomeCodexHookSourcePath as getCodexExplicitHomeHookSourcePath,
  normalizeCodexTrustSourcePath as normalizeCodexHookSourcePath
} from '../../trust/identity/codex-trust-identity'
import { LEGACY_CODEX_HOOKS_BACKUP_FILE } from '../../../../shared/legacy/orca-persisted-names'
import { LOFT_AGENT_CONFIG_NAMES } from '../../../../shared/loft-persisted-names'

export function getRealHomeHooksJsonPath(): string {
  return join(getSystemCodexHomePath(), 'hooks.json')
}

/** Approve spelled and resolved paths because symlinked homes can use either key. */
export function getRealHomeHookKeySourcePaths(
  hooksJsonPath: string = getRealHomeHooksJsonPath()
): [string, ...string[]] {
  const spelled = normalizeCodexHookSourcePath(hooksJsonPath)
  const resolved = getCodexExplicitHomeHookSourcePath(hooksJsonPath)
  return resolved === spelled ? [spelled] : [spelled, resolved]
}

// Keep the pristine backup separate from writeHooksJson's rolling hooks.json.bak.
function getRealHomeHookStateDir(userDataPath: string): string {
  return join(userDataPath, 'codex-real-home-hooks')
}

export class HooksJsonChangedError extends Error {
  constructor() {
    super('Codex hooks.json changed since Agent Loft read it')
    this.name = 'HooksJsonChangedError'
  }
}

export function readRealHomeHooksFileProblem(): string | null {
  const hooksJsonPath = getRealHomeHooksJsonPath()
  const { raw, config } = readHooksJsonWithRaw(hooksJsonPath)
  if (raw === null) {
    return null
  }
  return isAddableHooksFile(config)
    ? null
    : `Agent Loft cannot add its hook to ${hooksJsonPath}, so Agent Loft shows no status for ~/.codex`
}

// Reject shapes Codex skips so adding Agent Loft hooks cannot clobber unsupported user data.
export function isAddableHooksFile(config: HooksConfig | null): config is HooksConfig {
  return (
    config !== null &&
    Object.keys(config).every((key) => key === 'hooks' || key === 'description') &&
    (config.hooks === undefined ||
      (isPlainObject(config.hooks) && Object.values(config.hooks).every(Array.isArray)))
  )
}

export function assertHooksJsonGeneration(
  hooksJsonPath: string,
  hooksWritePath: string,
  expectedRaw: string | null
): void {
  const currentRaw = existsSync(hooksJsonPath) ? readFileSync(hooksJsonPath, 'utf-8') : null
  if (currentRaw !== expectedRaw || resolveHooksJsonWritePath(hooksJsonPath) !== hooksWritePath) {
    throw new HooksJsonChangedError()
  }
}

/** `hooks.json.pre-orca` → `hooks.json.pre-agent-loft`; an existing new backup wins. */
export function moveLegacyCodexHooksBackup(backupDir: string): void {
  const legacyPath = join(backupDir, LEGACY_CODEX_HOOKS_BACKUP_FILE)
  const backupPath = join(backupDir, LOFT_AGENT_CONFIG_NAMES.codexHooksBackupFile)
  if (!existsSync(legacyPath)) {
    return
  }
  if (existsSync(backupPath)) {
    rmSync(legacyPath, { force: true })
  } else {
    renameSync(legacyPath, backupPath)
  }
}

export function backupRealHomeHooksJsonOnce(
  userDataPath: string,
  previousRaw: string | null
): void {
  if (previousRaw === null) {
    return
  }
  const backupDir = getRealHomeHookStateDir(userDataPath)
  const backupPath = join(backupDir, LOFT_AGENT_CONFIG_NAMES.codexHooksBackupFile)
  // 1.7.x's backup holds the user's hooks.json from before Agent Loft first edited it.
  moveLegacyCodexHooksBackup(backupDir)
  if (existsSync(backupPath)) {
    return
  }
  // Backup failure must prevent real-home mutation and retain the managed lane.
  mkdirSync(backupDir, { recursive: true })
  writeFileAtomically(backupPath, previousRaw, { mode: 0o600 })
}
