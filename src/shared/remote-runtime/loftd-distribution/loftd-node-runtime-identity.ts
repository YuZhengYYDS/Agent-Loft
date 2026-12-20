import { NODE_RUNTIME_PIN } from '../../node-runtime/node-runtime-pin'
import type { LoftdPreflightRuntimeIdentity } from './loftd-profile-preflight'

/** What a Node slot's candidate must report: the pinned runtime, never a host Node. */
export const LOFTD_NODE_RUNTIME_IDENTITY: LoftdPreflightRuntimeIdentity = {
  runtime: 'node',
  runtimeVersion: NODE_RUNTIME_PIN.version
}
