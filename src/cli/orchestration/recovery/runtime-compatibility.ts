import { basename } from 'node:path'
import { RuntimeClientError } from '../../runtime/connection/types'
import {
  LEGACY_CLI_COMMAND,
  LEGACY_DEV_CLI_COMMAND,
  LEGACY_IDE_CLI_COMMAND
} from '../../../shared/legacy/orca-persisted-names'

// A packaged launcher and a shared tool process publish ORCA_CLI_COMMAND as their executable's path.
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

export function resolveCompatibilityCliCommand():
  | 'agent-loft'
  | typeof LEGACY_CLI_COMMAND
  | typeof LEGACY_IDE_CLI_COMMAND
  | typeof LEGACY_DEV_CLI_COMMAND {
  return (
    compatibilityCommand(process.env.AGENT_LOFT_CLI_COMMAND ?? process.env.ORCA_CLI_COMMAND) ??
    (process.platform === 'darwin'
      ? 'agent-loft'
      : process.platform === 'linux'
        ? LEGACY_IDE_CLI_COMMAND
        : LEGACY_CLI_COMMAND)
  )
}

export function resolvePackagedWindowsCompatibilityCommand():
  | typeof LEGACY_CLI_COMMAND
  | typeof LEGACY_IDE_CLI_COMMAND
  | undefined {
  if (
    (process.env.AGENT_LOFT_WINDOWS_PACKAGED_CLI_LAUNCHER ??
      process.env.ORCA_WINDOWS_PACKAGED_CLI_LAUNCHER) !== '1'
  ) {
    return undefined
  }
  const command = compatibilityCommand(
    process.env.AGENT_LOFT_CLI_COMMAND ?? process.env.ORCA_CLI_COMMAND
  )
  if (command === LEGACY_CLI_COMMAND || command === LEGACY_IDE_CLI_COMMAND) {
    return command
  }
  throw new RuntimeClientError(
    'invalid_argument',
    'The packaged Agent Loft launcher did not provide a valid resume command. No question was created.'
  )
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
    (process.env.AGENT_LOFT_DEV_CLI_INVOCATION ?? process.env.ORCA_DEV_CLI_INVOCATION) === '1' ||
    ((process.env.AGENT_LOFT_USER_DATA_PATH ?? process.env.ORCA_USER_DATA_PATH)?.includes(
      LEGACY_DEV_CLI_COMMAND
    ) ??
      false)
  )
}

// Linux desktop installs the app CLI as `orca-ide` (GNOME's screen reader owns `orca`), while
// Orca terminals advertise their shim via ORCA_CLI_COMMAND, dev launchers are `orca-dev`, and
// SSH/headless Node CLIs stay `orca`.
export function resolveInvokedCliCommand(): string {
  if (process.platform === 'darwin') {
    return isDevCliInvocation() ? 'orca-dev' : 'agent-loft'
  }
  if (process.platform !== 'linux') {
    return LEGACY_CLI_COMMAND
  }
  const configured = (process.env.AGENT_LOFT_CLI_COMMAND ?? process.env.ORCA_CLI_COMMAND)?.trim()
  if (configured) {
    return basename(configured)
  }
  if (isDevCliInvocation()) {
    return LEGACY_DEV_CLI_COMMAND
  }
  return process.env.ELECTRON_RUN_AS_NODE === '1' ? LEGACY_IDE_CLI_COMMAND : LEGACY_CLI_COMMAND
}

// Command lines only: leaves `name:orca`, paths, `agent-loft://`, `orca-ide` and quoted `orca` names intact.
const CLI_COMMAND_WORD = /(^|[\s`(])(?:orca|agent-loft)(?=\s|$)/gm
// Recovery prose may embed arbitrary user selector values (e.g. `name:my orca project`); rewrite executable positions only.
const NEXT_STEP_CLI_COMMAND_WORD = /(^|[`$']\s*|\b(?:Run|run)\s+)(?:orca|agent-loft)(?=\s|$)/gm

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
