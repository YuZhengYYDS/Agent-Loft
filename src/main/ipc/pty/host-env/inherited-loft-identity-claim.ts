// Imported first by orcad's entries (esbuild runs it first); the built Electron main and daemon drop
// the same keys from their banner (config/build-plugins/inherited-loft-identity-banner.ts).
import { isCliProcess } from '../../../../shared/runtime/cli-process-marker'
import { dropInheritedOrcaIdentityEnv } from './inherited-loft-identity-env'

// The packaged CLI loads this through a shared main chunk; it must keep its caller's pane key.
if (!isCliProcess()) {
  dropInheritedOrcaIdentityEnv()
}
