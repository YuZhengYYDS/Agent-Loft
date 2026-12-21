import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { PI_BOT_TOOLS_EXTENSION_FILE } from '../../../bots/bot-tools-pi'
import { PI_BACKGROUND_WORK_BRIDGE_FILE } from '../background-work/rpc-background-work-bridge-source'
import {
  LEGACY_PI_BACKGROUND_WORK_BRIDGE_FILE,
  LEGACY_PI_BOT_TOOLS_EXTENSION_FILE
} from '../../../../shared/legacy/orca-persisted-names'

/** The 1.7.x file each extension replaces; deleted on the next write so Pi never loads both. */
const LEGACY_PI_EXTENSION_FILES: Record<string, string> = {
  [PI_BOT_TOOLS_EXTENSION_FILE]: LEGACY_PI_BOT_TOOLS_EXTENSION_FILE,
  [PI_BACKGROUND_WORK_BRIDGE_FILE]: LEGACY_PI_BACKGROUND_WORK_BRIDGE_FILE
}

/** Writes an extension Agent Loft loads into Pi once per content change and returns its path. */
export async function writePiExtensionFile(
  directory: string,
  file: string,
  source: string
): Promise<string> {
  const path = join(directory, file)
  const legacyFile = LEGACY_PI_EXTENSION_FILES[file]
  if (legacyFile) {
    await rm(join(directory, legacyFile), { force: true }).catch(() => {})
  }
  if ((await readFile(path, 'utf8').catch(() => null)) === source) {
    return path
  }
  // Pi exits when an extension fails to load, so a concurrent launch must never read a partial file.
  await mkdir(directory, { recursive: true })
  const staged = `${path}.${randomUUID()}.tmp`
  try {
    await writeFile(staged, source)
    await rename(staged, path)
  } catch (error) {
    await rm(staged, { force: true }).catch(() => {})
    throw error
  }
  return path
}
