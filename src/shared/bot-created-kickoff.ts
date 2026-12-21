import { LEGACY_BOT_KICKOFF } from './legacy/orca-persisted-names'

/** Agent Loft's turn to a bot it just created; the chat shows a notice row in its place. */
// legacy-read: data written by Agent Loft <=1.6.5
export const LEGACY_KICKOFF = LEGACY_BOT_KICKOFF

export const BOT_CREATED_KICKOFF = 'Agent Loft: you were just created. Start your first-run setup.'

/** What status shows as the kickoff turn's prompt, since the owner never typed it. */
export const BOT_CREATED_STATUS_LABEL = 'Getting set up'

/** A hook reports the kickoff as the agent's prompt, so status producers relabel it. An import's
 *  kickoff starts with it too. */
export function isBotCreatedKickoff(prompt: string): boolean {
  const text = prompt.trim()
  const prefix = [BOT_CREATED_KICKOFF, LEGACY_KICKOFF].find((start) => text.startsWith(start))
  if (!prefix) {
    return false
  }
  const rest = text.slice(prefix.length)
  return (
    rest === '' ||
    [
      ' Your owner made you for these workspaces: ',
      ' Your owner made you to take over "',
      ' You came from ',
      ' You were made from the '
    ].some((lead) => rest.startsWith(lead))
  )
}
