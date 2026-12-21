import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { reclaimExitedOwner } from '../persistence/profile-state/access/profile-state-access-owner'

/**
 * Why a process still takes part in `dataRoot`'s profile state, or null. A machine-key 1.7.x server
 * on a shared home registers in the login home's folder; owners on other machines cannot be judged
 * and count as live. Owners proven gone are cleared, as 1.7.x itself does.
 */
export function liveProfileStateParticipant(dataRoot: string): string | null {
  const access = join(dataRoot, '.profile-state-access')
  let participants: string[]
  try {
    participants = readdirSync(join(access, 'participants'))
  } catch {
    participants = []
  }
  for (const owner of [
    join(access, 'maintenance'),
    ...participants.map((entry) => join(access, 'participants', entry))
  ]) {
    try {
      reclaimExitedOwner(owner)
    } catch (error) {
      return error instanceof Error ? error.message : String(error)
    }
  }
  return null
}
