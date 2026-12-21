import { LoftdBindAddressError } from '../../../shared/remote-runtime/loftd-lifecycle/loftd-bind-address'
import { LoftdBundledRuntimeError } from '../runtime-launch/loftd-bundled-runtime'
import { LoftdInstanceLockError } from '../instance-lock/loftd-data-root-privacy'
import { ProfileStateAccessError } from '../../persistence/profile-state/access/profile-state-access-error'
import { ORCAD_EXIT_CONFIGURATION } from './loftd-configuration-exit'
import { SINGLE_INSTANCE_ALREADY_RUNNING_EXIT_CODE } from '../../../shared/app-lifecycle/launch/single-instance-exit-code'
import { LOFTD_EXIT_TERMINALS_NOT_DURABLE } from '../../../shared/remote-runtime/serve-supervisor/serve-supervised-terminal-durability'
import { LoftdTerminalsNotDurableError } from './loftd-serve-supervision'

export const LOFTD_EXIT_FAILED = 1

export function resolveLoftdExitCode(error: unknown): number {
  // Supervisors wait for an existing holder instead of abandoning the host.
  if (
    error instanceof LoftdInstanceLockError &&
    error.code === 'loftd_instance_lock_holder_unverifiable'
  ) {
    return SINGLE_INSTANCE_ALREADY_RUNNING_EXIT_CODE
  }
  if (error instanceof LoftdTerminalsNotDurableError) {
    return LOFTD_EXIT_TERMINALS_NOT_DURABLE
  }
  return error instanceof LoftdInstanceLockError ||
    error instanceof LoftdBindAddressError ||
    error instanceof LoftdBundledRuntimeError ||
    error instanceof ProfileStateAccessError
    ? ORCAD_EXIT_CONFIGURATION
    : LOFTD_EXIT_FAILED
}
