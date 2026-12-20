import { homedir } from 'node:os'
import { join } from 'node:path'
import { LOFT_AGENT_HOOKS_FOLDER, LOFT_DOT_DIR } from '../../../../shared/loft-persisted-names'

/** `~/.agent-loft/agent-hooks`: one folder every Agent Loft instance on this machine shares. */
export function getSharedManagedScriptDir(home: string = homedir()): string {
  return join(home, LOFT_DOT_DIR, LOFT_AGENT_HOOKS_FOLDER)
}

// Parallel Agent Loft instances must share one user-wide script path.
export function getSharedManagedScriptPath(scriptFileName: string): string {
  return join(getSharedManagedScriptDir(), scriptFileName)
}
