import {
  LEGACY_HOOK_PARENT_CAPTURE,
  LEGACY_POSIX_HOOK_ASYNC_FLAG
} from '../../../../shared/legacy/orca-persisted-names'
import { HOOK_PARENT_CAPTURE } from '../scripts/hook-process-capture'
import {
  LEGACY_WINDOWS_GIT_BASH_HOOK_ENVIRONMENT_GUARD,
  LEGACY_WINDOWS_POWERSHELL_HOOK_ENVIRONMENT_GUARD,
  WINDOWS_GIT_BASH_HOOK_ENVIRONMENT_GUARD,
  WINDOWS_POWERSHELL_HOOK_ENVIRONMENT_GUARD
} from '../scripts/hook-stdin-contract'
import { POSIX_HOOK_ASYNC_FLAG } from './posix-hook-command'

// Pieces of a managed hook command in both spellings: 1.7.1's entries stay ours until reconcile rewrites them.
export const ASYNC_FLAGS = [POSIX_HOOK_ASYNC_FLAG, LEGACY_POSIX_HOOK_ASYNC_FLAG]
export const PARENT_CAPTURES = [HOOK_PARENT_CAPTURE, LEGACY_HOOK_PARENT_CAPTURE]
export const GIT_BASH_GUARDS = [
  WINDOWS_GIT_BASH_HOOK_ENVIRONMENT_GUARD,
  LEGACY_WINDOWS_GIT_BASH_HOOK_ENVIRONMENT_GUARD
]
export const POWERSHELL_GUARDS = [
  WINDOWS_POWERSHELL_HOOK_ENVIRONMENT_GUARD,
  LEGACY_WINDOWS_POWERSHELL_HOOK_ENVIRONMENT_GUARD
]

export function stripLeading(text: string, prefixes: readonly string[]): string {
  const prefix = prefixes.find((candidate) => text.startsWith(candidate))
  return prefix === undefined ? text : text.slice(prefix.length).trimStart()
}

export function stripGuard(text: string, guards: readonly string[]): string {
  const rest = stripLeading(text, guards)
  return rest !== text && rest.startsWith(';') ? rest.slice(1).trimStart() : rest
}
