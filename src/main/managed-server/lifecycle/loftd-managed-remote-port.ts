import { LOFTD_MANAGED_REMOTE_PORT } from '../../../shared/remote-runtime/loftd-lifecycle/loftd-managed-runtime'

/** Test-only: a run on a machine whose own Agent Loft holds the managed port moves its servers off it. Unset, this is always the fixed port. */
export function loftdManagedRemotePort(): number {
  const raw = process.env.AGENT_LOFT_TEST_MANAGED_SERVER_PORT
  const port = raw ? Number(raw) : Number.NaN
  return Number.isInteger(port) && port > 1024 && port < 65_536 ? port : LOFTD_MANAGED_REMOTE_PORT
}
