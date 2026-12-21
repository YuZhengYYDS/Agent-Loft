import { basename } from 'node:path'
import {
  LEGACY_CLI_COMMAND,
  LEGACY_DEV_CLI_COMMAND,
  LEGACY_IDE_CLI_COMMAND
} from '../../../shared/legacy/orca-persisted-names'

// A packaged launcher and a shared tool process publish AGENT_LOFT_CLI_COMMAND as their executable's path.
function compatibilityCommand(
  raw: string | undefined
):
  | 'agent-loft'
  | typeof LEGACY_CLI_COMMAND
  | typeof LEGACY_IDE_CLI_COMMAND
  | typeof LEGACY_DEV_CLI_COMMAND
  | undefined {
  const name = basename((raw ?? '').trim().replaceAll('\\', '/'))
    .replace(/\.(exe|cmd)$/i, '')
    .toLowerCase()
  return name === 'agent-loft' ||
    name === LEGACY_CLI_COMMAND ||
    name === LEGACY_IDE_CLI_COMMAND ||
    name === LEGACY_DEV_CLI_COMMAND
    ? name
    : undefined
}

export function resolveCompatibilityCliCommand(): 'agent-loft' | typeof LEGACY_DEV_CLI_COMMAND {
  return compatibilityCommand(process.env.AGENT_LOFT_CLI_COMMAND) === LEGACY_DEV_CLI_COMMAND
    ? LEGACY_DEV_CLI_COMMAND
    : 'agent-loft'
}

export function resolvePackagedWindowsCompatibilityCommand(): 'agent-loft' | undefined {
  return process.env.AGENT_LOFT_WINDOWS_PACKAGED_CLI_LAUNCHER === '1' ? 'agent-loft' : undefined
}

export async function flushOrchestrationStdout(): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    process.stdout.write('', (error) => {
      if (error) {
        reject(error)
      } else {
        resolve()
      }
    })
  })
}

export function isDevCliInvocation(): boolean {
  return (
    process.env.AGENT_LOFT_DEV_CLI_INVOCATION === '1' ||
    (process.env.AGENT_LOFT_USER_DATA_PATH?.includes(LEGACY_DEV_CLI_COMMAND) ?? false)
  )
}

// Agent Loft terminals advertise their shim via AGENT_LOFT_CLI_COMMAND; dev launchers are `orca-dev`.
export function resolveInvokedCliCommand(): string {
  return isDevCliInvocation() ? LEGACY_DEV_CLI_COMMAND : 'agent-loft'
}

// Command lines only: leaves `name:orca`, paths, `agent-loft://`, `orca-ide` and quoted `orca` names intact.
const CLI_COMMAND_WORD = new RegExp(
  String.raw`(^|[\s\`(])(?:${LEGACY_CLI_COMMAND}|agent-loft)(?=\s|$)`,
  'gm'
)
// Recovery prose may embed arbitrary user selector values (e.g. `name:my orca project`); rewrite executable positions only.
const NEXT_STEP_CLI_COMMAND_WORD = new RegExp(
  String.raw`(^|[\`$']\s*|\b(?:Run|run)\s+)(?:${LEGACY_CLI_COMMAND}|agent-loft)(?=\s|$)`,
  'gm'
)

export function withInvokedCliCommand(text: string): string {
  const command = resolveInvokedCliCommand()
  return text.replace(CLI_COMMAND_WORD, (_match, prefix: string) => `${prefix}${command}`)
}

export function withInvokedCliCommandInNextStep(text: string): string {
  const command = resolveInvokedCliCommand()
  return text.replace(NEXT_STEP_CLI_COMMAND_WORD, (_match, prefix: string) => `${prefix}${command}`)
}

export function withInvokedCliCommandInErrorData(data: unknown): unknown {
  if (!data || typeof data !== 'object' || !('nextSteps' in data)) {
    return data
  }
  const rawSteps = (data as { nextSteps?: unknown }).nextSteps
  if (!Array.isArray(rawSteps)) {
    return data
  }
  return {
    ...data,
    nextSteps: rawSteps.map((step) =>
      typeof step === 'string' ? withInvokedCliCommandInNextStep(step) : step
    )
  }
}
