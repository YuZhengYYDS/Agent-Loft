import { join } from 'node:path'
import { hashOrcadLauncher } from '../../../shared/remote-runtime/loftd-distribution/loftd-build-identity'
import { ORCAD_LAUNCHER_FILENAME } from '../../../shared/remote-runtime/loftd-distribution/loftd-artifacts'

export function computeLocalOrcadBuildHash(localOrcadDir: string): string {
  return hashOrcadLauncher(join(localOrcadDir, ORCAD_LAUNCHER_FILENAME))
}
