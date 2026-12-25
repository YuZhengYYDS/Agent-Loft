// @protected-copy: install refusals and trust-event errors.
import { translate } from '@/i18n/i18n'
import type { Translate } from '@/i18n/use-translate'
import { LEGACY_PLUGIN_MANIFEST_FILE } from '../../../../../shared/legacy/orca-persisted-names'
import { OLD_PLUGIN_API_PREFIX } from '../../../../../shared/plugins/manifest/plugin-sdk-names'

/** The loader's own words: they name the old and the new name, which no translation can. */
function oldPluginApiDetail(detail: string): string | null {
  const start = detail.indexOf(OLD_PLUGIN_API_PREFIX)
  return start === -1 ? null : detail.slice(start)
}

function errorText(cause: unknown): string {
  return (cause instanceof Error ? cause.message : String(cause)).toLowerCase()
}

export function pluginInstallErrorMessage(cause: unknown): string {
  const detail = errorText(cause)
  const oldApi = oldPluginApiDetail(cause instanceof Error ? cause.message : String(cause))
  if (oldApi) {
    return oldApi
  }
  if (
    (detail.includes('agent-loft-plugin.json') || detail.includes(LEGACY_PLUGIN_MANIFEST_FILE)) &&
    /(missing|unreadable|no )/.test(detail)
  ) {
    return translate(
      'auto.components.settings.pluginError.installManifestMissing',
      "No readable agent-loft-plugin.json was found. Choose the plugin's root folder."
    )
  }
  if (detail.includes('invalid manifest')) {
    return translate(
      'auto.components.settings.pluginError.installManifestInvalid',
      'agent-loft-plugin.json is invalid. Ask the plugin author to fix the manifest.'
    )
  }
  if (detail.includes('requires agent loft') || detail.includes('requires orca')) {
    return translate(
      'auto.components.settings.pluginError.incompatible',
      'This plugin requires a different Agent Loft version.'
    )
  }
  if (/(symlink|outside|absolute|path traversal|drive prefix)/.test(detail)) {
    return translate(
      'auto.components.settings.pluginError.installUnsafePath',
      'The plugin contains an unsafe file path or symlink and was not installed.'
    )
  }
  if (/(exceeds|too many)/.test(detail)) {
    return translate(
      'auto.components.settings.pluginError.installLimit',
      "The plugin exceeds Agent Loft's install size or file-count limits."
    )
  }
  if (detail.includes('moved after it was checked')) {
    return translate(
      'auto.components.settings.pluginError.installGitMoved',
      'The repository changed after Agent Loft checked it. Try again.'
    )
  }
  // Why: a fork of an official template keeps its reserved id/publisher, and this refusal used to
  // fall through to a generic failure with no hint to rename (#12598). Checked before the Git
  // heuristic because a reserved key such as `github.x` contains "git".
  if (detail.includes('reserved for official agent loft plugins')) {
    return translate(
      'auto.components.settings.pluginError.installReservedIdentity',
      'This plugin uses a name reserved for official Agent Loft plugins, which install only from Agent Loft’s catalog. For your own copy or fork, change "id" in agent-loft-plugin.json so it doesn’t start with "orca-", and set "publisher" to your own name.'
    )
  }
  if (/(git|repository|fetch|clone|checkout|remote)/.test(detail)) {
    return translate(
      'auto.components.settings.pluginError.installGit',
      "Couldn't fetch this Git revision. Check the URL, #ref, and access."
    )
  }
  return translate(
    'auto.components.settings.PluginInstallDialog.installFailed',
    'Plugin installation failed. Check the source and try again.'
  )
}

/** `installed`: a copy Agent Loft installed, so its user can't edit the manifest; dev folders can. */
export function invalidPluginErrorMessage(
  detailValue: string,
  installed = false,
  t: Translate = translate
): string {
  const oldApi = oldPluginApiDetail(detailValue)
  // Why installed first: installed copies are immutable; never leak local paths or shell commands.
  if (oldApi && installed) {
    return t(
      'auto.components.settings.pluginError.installedOldPluginApi',
      "This plugin was built for an older Agent Loft version and can't load. Update or reinstall it."
    )
  }
  if (oldApi) {
    return oldApi
  }
  const detail = detailValue.toLowerCase()
  // Why everything but a version gap: the user of an installed copy can't fix its files.
  if (installed && !detail.includes('requires agent loft') && !detail.includes('requires orca')) {
    return t(
      'auto.components.settings.pluginError.installedManifestUnloadable',
      "This version can't load in this Agent Loft. Update or reinstall it."
    )
  }
  if (detail.includes('missing agent-loft-plugin.json')) {
    return t(
      'auto.components.settings.pluginError.invalidManifestMissing',
      'The plugin root is missing agent-loft-plugin.json. Add it, then refresh plugins.'
    )
  }
  if (detail.includes('invalid manifest')) {
    return t(
      'auto.components.settings.pluginError.invalidManifest',
      'agent-loft-plugin.json is invalid. Fix it, then refresh plugins.'
    )
  }
  if (detail.includes('artifact')) {
    return t(
      'auto.components.settings.pluginError.invalidArtifact',
      'A worker or panel file is missing or unsafe. Fix it, then refresh.'
    )
  }
  if (detail.includes('requires agent loft') || detail.includes('requires orca')) {
    return t(
      'auto.components.settings.pluginError.incompatible',
      'This plugin requires a different Agent Loft version.'
    )
  }
  return t(
    'auto.components.settings.PluginSettingsRow.invalidPluginError',
    "This plugin's files are invalid. Fix them, then refresh."
  )
}

export function pluginConsentErrorMessage(cause: unknown): string {
  const detail = errorText(cause)
  if (/(changed|fingerprint|current|stale|review)/.test(detail)) {
    return translate(
      'auto.components.settings.pluginError.consentChanged',
      'This plugin changed while you were reviewing it. Review it again.'
    )
  }
  return translate(
    'auto.components.settings.PluginConsentDialog.decisionFailed',
    'Could not save the permission decision. Try again.'
  )
}
