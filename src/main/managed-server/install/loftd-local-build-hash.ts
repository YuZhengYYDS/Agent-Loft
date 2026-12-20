import { join } from 'node:path'
import { hashLoftdLauncher } from '../../../shared/remote-runtime/loftd-distribution/loftd-build-identity'
import { LOFTD_LAUNCHER_FILENAME } from '../../../shared/remote-runtime/loftd-distribution/loftd-artifacts'

export function computeLocalLoftdBuildHash(localLoftdDir: string): string {
  return hashLoftdLauncher(join(localLoftdDir, LOFTD_LAUNCHER_FILENAME))
}
