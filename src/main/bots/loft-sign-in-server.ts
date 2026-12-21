import { hostname } from 'node:os'
import type { LoftSignInServer } from '../../shared/bots/host-loft-sign-in'

/** This host's name for its signed-out copy when it is a headless Agent Loft server (`orca serve`, loftd),
 *  as `orca auth login` names it; null on a computer with Agent Loft's window. */
export function loftSignInServer(runtime: { servesWithoutWindow(): boolean }): LoftSignInServer {
  return runtime.servesWithoutWindow() ? hostname().slice(0, 256) : null
}
