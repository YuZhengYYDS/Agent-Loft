import { lstatSync, renameSync, rmSync } from 'node:fs'
import {
  hookDefinitionHasManagedCommand,
  removeManagedCommands,
  type ManagedCommandPredicate
} from '../commands/managed-hook-command-matching'
import type { SFTPWrapper } from 'ssh2'
import type { HooksConfig } from './hook-config-schema'
import { readHooksJsonWithRaw } from './hooks-json-read'
import { readHooksJsonRemoteWithRaw, writeHooksJsonRemote } from './hooks-json-remote'
import { writeHooksJson } from './hooks-json-write'
import { unlink } from '../remote/hook-sftp-operations'

function lstatOrNull(path: string): ReturnType<typeof lstatSync> | null {
  try {
    return lstatSync(path)
  } catch {
    return null
  }
}

/**
 * Retires a hook file 1.7.x kept under the old product name. When the new name is free the file
 * moves there whole (user entries and an empty opt-out file included). Otherwise only Agent Loft's
 * entries leave it, and the file goes once nothing else is left; a symlink is edited through.
 * 1.7.x may write the old file again while it runs, so installers call this on every install.
 */
export function retireLegacyHookFile(
  legacyPath: string,
  currentPath: string,
  isManagedCommand: ManagedCommandPredicate
): 'absent' | 'moved' | 'cleaned' | 'kept' {
  const legacy = lstatOrNull(legacyPath)
  if (!legacy) {
    return 'absent'
  }
  if (!lstatOrNull(currentPath)) {
    renameSync(legacyPath, currentPath)
    return 'moved'
  }
  const stripped = stripManagedHooks(readHooksJsonWithRaw(legacyPath).config, isManagedCommand)
  if (!stripped) {
    return 'kept'
  }
  if (stripped.onlyOurs && !legacy.isSymbolicLink()) {
    rmSync(legacyPath, { force: true })
  } else {
    writeHooksJson(legacyPath, stripped.config)
  }
  return 'cleaned'
}

/** Remote hosts: the old file loses Agent Loft's entries and goes once nothing else is left. */
export async function retireLegacyHookFileRemote(
  sftp: SFTPWrapper,
  legacyPath: string,
  isManagedCommand: ManagedCommandPredicate
): Promise<void> {
  const { raw, config } = await readHooksJsonRemoteWithRaw(sftp, legacyPath)
  const stripped = raw === null ? null : stripManagedHooks(config, isManagedCommand)
  if (!stripped) {
    return
  }
  await (stripped.onlyOurs
    ? unlink(sftp, legacyPath)
    : writeHooksJsonRemote(sftp, legacyPath, stripped.config, { computedFrom: raw }))
}

/** Null when the file holds none of Agent Loft's entries (or does not parse). */
function stripManagedHooks(
  config: HooksConfig | null,
  isManagedCommand: ManagedCommandPredicate
): { config: HooksConfig; onlyOurs: boolean } | null {
  if (!config) {
    return null
  }
  let changed = false
  const nextHooks: NonNullable<HooksConfig['hooks']> = {}
  for (const [eventName, definitions] of Object.entries(config.hooks ?? {})) {
    if (!Array.isArray(definitions)) {
      nextHooks[eventName] = definitions
      continue
    }
    changed ||= definitions.some((definition) =>
      hookDefinitionHasManagedCommand(definition, isManagedCommand)
    )
    const cleaned = removeManagedCommands(definitions, isManagedCommand)
    if (cleaned.length > 0) {
      nextHooks[eventName] = cleaned
    }
  }
  if (!changed) {
    return null
  }
  return { config: { ...config, hooks: nextHooks }, onlyOurs: Object.keys(nextHooks).length === 0 }
}
