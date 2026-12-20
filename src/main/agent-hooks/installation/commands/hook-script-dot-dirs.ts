import {
  LEGACY_CODEX_HOOK_FORM_MARKER,
  LEGACY_DOT_DIR
} from '../../../../shared/legacy/orca-persisted-names'
import { LOFT_DOT_DIR } from '../../../../shared/loft-persisted-names'

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** Regex source for the home folder holding `agent-hooks`: 1.8.0's, or 1.7.x's that reconcile replaces. */
export const HOOK_SCRIPT_DOT_DIR_PATTERN = `(?:${[LOFT_DOT_DIR, LEGACY_DOT_DIR].map(escapeRegExp).join('|')})`

/** The `: orca-agent-hook-form=N;` prefix Codex hook commands carry (the word stays for 1.7.x). */
export const HOOK_FORM_MARKER_PREFIX = new RegExp(
  String.raw`^:\s+${LEGACY_CODEX_HOOK_FORM_MARKER}\d+;\s*`
)

const RUNTIME_HOME_SCRIPT = String.raw`("\$\{HOME-\}\/${HOOK_SCRIPT_DOT_DIR_PATTERN}\/agent-hooks\/[^"]+")`
/** The Git Bash/PowerShell branch of a runtime-home hook command, both scripts captured. */
export const RUNTIME_HOME_WINDOWS_BRANCH = new RegExp(
  String.raw`^if\s+\[\s+-f\s+${RUNTIME_HOME_SCRIPT}\s+\];\s+then\s+case\s+"\$\{HOME-\}"\s+in\s+[\s\S]+?\)\s+if\s+\[\s+-f\s+"\$\{SYSTEMROOT-\}\/System32\/WindowsPowerShell\/v1\.0\/powershell\.exe"\s+\];\s+then\s+([\s\S]+?);\s+else\s+([\s\S]+?);\s+fi\s+;;\s+\*\)\s+${RUNTIME_HOME_SCRIPT}\s+;;\s+esac;\s+else\s+([\s\S]+?);\s+fi$`
)
