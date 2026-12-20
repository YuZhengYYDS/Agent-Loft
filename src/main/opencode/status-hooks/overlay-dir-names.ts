import { createHash } from 'node:crypto'
import { LOFT_AGENT_CONFIG_NAMES } from '../../../shared/loft-persisted-names'

export const OPENCODE_OVERLAY_DIR = 'opencode-config-overlays'
export const ORCA_OPENCODE_PLUGIN_FILE = LOFT_AGENT_CONFIG_NAMES.opencodeStatusPlugin

export function toSafeDirName(id: string): string {
  return createHash('sha256').update(id).digest('hex').slice(0, 32)
}

export function sourceOverlayDirName(sourceConfigDir: string): string {
  return toSafeDirName(`source:${sourceConfigDir}`)
}
