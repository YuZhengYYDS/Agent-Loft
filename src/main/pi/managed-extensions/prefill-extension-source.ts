import type { PiAgentKind } from '../../../shared/agent-launch/catalog/pi-agent-kind'
import { PI_PREFILL_EXTENSION_FILE } from '../../../shared/agent-launch/plugins/pi/pi-managed-extension-names'
import { agentLoftEnvName } from '../../../shared/loft-env'

export const LOFT_PI_PREFILL_EXTENSION_FILE = PI_PREFILL_EXTENSION_FILE

// Keep draft variables agent-specific so Pi and OMP cannot consume each other's prefill.
type PrefillAgentKind = Exclude<PiAgentKind, 'prime-agent'>

const PREFILL_ENV_VAR_BY_KIND: Record<PrefillAgentKind, string> = {
  pi: 'ORCA_PI_PREFILL',
  omp: 'ORCA_OMP_PREFILL'
}

export function getPiPrefillExtensionSource(kind: PrefillAgentKind): string {
  return ['export default function (pi) {', ...getPiPrefillHandlerSourceLines(kind), '}', ''].join(
    '\n'
  )
}

export function getPiPrefillHandlerSourceLines(
  kind: PrefillAgentKind,
  wrapInStatusOwner = false
): string[] {
  const envVar = PREFILL_ENV_VAR_BY_KIND[kind]
  const loftVar = agentLoftEnvName(envVar)
  const register = wrapInStatusOwner && kind === 'omp' ? 'onStatus' : 'pi.on'
  return [
    `  ${register}('session_start', async (event, ctx) => {`,
    '    if (!(process.env.AGENT_LOFT_PANE_KEY || process.env.ORCA_PANE_KEY) || ctx?.hasUI === false) return',
    ...(kind === 'pi' ? ["    if (event.reason !== 'startup') return"] : []),
    `    const prefill = process.env.${loftVar} ?? process.env.${envVar}`,
    "    if (!prefill || typeof ctx?.ui?.setEditorText !== 'function') return",
    `    delete process.env.${loftVar}`,
    `    delete process.env.${envVar}`,
    '    try {',
    '      ctx.ui.setEditorText(prefill)',
    '    } catch {}',
    '  })'
  ]
}
