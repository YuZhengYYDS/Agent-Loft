import {
  clearEnvCommand,
  commandSeparator,
  quoteStartupArg,
  type AgentStartupShell
} from './tui-agent-startup-shell'
import { agentLoftEnvName } from '../../loft-env'

const FUNCTION_NAME = '__orca_omp_draft'
const PREFILL_NAMES = [agentLoftEnvName('ORCA_OMP_PREFILL'), 'ORCA_OMP_PREFILL'] as const
export const OMP_DRAFT_LAUNCH_PREFIX = `eval 'builtin --query set' 2>/dev/null && eval 'function ${FUNCTION_NAME}; `

/** Clear the calling shell's prefill without replacing the agent's exit status. */
export function withOmpDraftCleanup(command: string, shell: AgentStartupShell): string {
  if (shell !== 'posix') {
    // cmd otherwise binds the cleanup to the guard's else branch.
    const launch = shell === 'cmd' ? `( ${command} )` : command
    return `${launch}${commandSeparator(shell)}${clearEnvCommand(PREFILL_NAMES, shell)}`
  }
  const fish = `function ${FUNCTION_NAME}; ${command}; set -l __orca_status $status; set -e -g ${PREFILL_NAMES.join(' ')}; return $__orca_status; end`
  const posix = `${FUNCTION_NAME}() { ${command}; set -- "$?"; unset ${PREFILL_NAMES.join(' ')}; return "$1"; }`
  // Fish supports builtin --query; other shells reject it without parsing the wrong definition.
  return `eval 'builtin --query set' 2>/dev/null && eval ${quoteStartupArg(fish, 'posix')} || eval ${quoteStartupArg(posix, 'posix')}; ${FUNCTION_NAME}`
}
