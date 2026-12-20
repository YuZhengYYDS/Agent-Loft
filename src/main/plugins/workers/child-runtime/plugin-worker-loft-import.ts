// No `node:module` import here: `agent-loft plugin test` loads this on Node 20.6, which has no registerHooks.
import {
  isOldPluginModuleSpecifier,
  isPluginModuleSpecifier,
  oldPluginModuleMessage
} from '../../../../shared/plugins/manifest/plugin-sdk-names'

/** The plugin SDK module or one of its subpaths, under the current or the <=1.7.x name. */
export const isLoftSpecifier = (specifier: string): boolean =>
  isPluginModuleSpecifier(specifier) || isOldPluginModuleSpecifier(specifier)

/** Why a worker cannot import `agent-loft` at run time; `agent-loft plugin test` says the same. */
export function pluginWorkerLoftImportMessage(specifier: string): string {
  if (isOldPluginModuleSpecifier(specifier)) {
    return oldPluginModuleMessage(specifier)
  }
  return `cannot import "${specifier}" at run time: it only provides types. Write \`import type { LoftWorkerApi } from 'agent-loft/worker'\` and use the \`loft\` object passed to activate(loft).`
}
