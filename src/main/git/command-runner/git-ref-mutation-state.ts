import {
  classifyGitCommand,
  findGitSubcommandIndex
} from '../../../shared/git/commands/git-command-classification'
import { LEGACY_CHECKPOINT_REFS_PREFIX } from '../../../shared/legacy/orca-persisted-names'
import { LOFT_CHECKPOINT_REFS_PREFIX } from '../../../shared/loft-persisted-names'
import { beginGitRefMutation } from '../refs/git-ref-change-signal'

const CHECKPOINT_REFS_PREFIXES = [LOFT_CHECKPOINT_REFS_PREFIX, LEGACY_CHECKPOINT_REFS_PREFIX].map(
  (prefix) => `${prefix}/`
)

function isCheckpointRef(ref: string): boolean {
  return CHECKPOINT_REFS_PREFIXES.some((prefix) => ref.startsWith(prefix))
}

function isLoftCheckpointUpdateRef(flags: readonly string[], stdin: string | undefined): boolean {
  if (flags.includes('--stdin')) {
    if (!stdin) {
      return false
    }
    const separator = flags.includes('-z') ? '\0' : '\n'
    const records = stdin.split(separator).filter((record) => record.length > 0)
    if (records.length === 0) {
      return false
    }
    return records.every((record) => {
      const ref = record.split(' ')[1] ?? ''
      return isCheckpointRef(ref)
    })
  }
  const positional = flags.filter((flag) => !flag.startsWith('-'))
  return positional.length > 0 && isCheckpointRef(positional[0]!)
}

export function trackGitRefMutation(args: readonly string[], stdin?: string): () => void {
  if (classifyGitCommand(args) === 'read') {
    return () => {}
  }
  const index = findGitSubcommandIndex(args)
  const command = args[index]
  const flags = args.slice(index + 1)
  if (
    [
      'ls-remote',
      'add',
      'update-index',
      'hash-object',
      'write-tree',
      'commit-tree',
      'read-tree'
    ].includes(command) ||
    (command === 'update-ref' && isLoftCheckpointUpdateRef(flags, stdin)) ||
    (command === 'restore' && flags.includes('--staged')) ||
    (command === 'apply' && flags.includes('--cached')) ||
    (command === 'merge-tree' && flags.includes('--write-tree'))
  ) {
    return () => {}
  }
  return beginGitRefMutation(null)
}
