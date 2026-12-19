import { beforeEach, describe, expect, it, vi } from 'vitest'
import type * as BranchSwitchTarget from './branch-switch-target'

const validateNewBranchName = vi.hoisted(() => vi.fn())
const gitExecFileAsync = vi.hoisted(() => vi.fn())

vi.mock('./branch-switch-target', async (importOriginal) => {
  const actual = await importOriginal<typeof BranchSwitchTarget>()
  return {
    ...actual,
    validateNewBranchName
  }
})
vi.mock('./branch-switch', () => ({
  withCheckoutLock: async <T>(_worktreePath: string, fn: () => Promise<T>) => fn()
}))
vi.mock('../../command-runner/git-exec-file', () => ({
  gitExecFileAsync
}))
vi.mock('../../source-control/git-read-cache-invalidation', () => ({
  runWithGitReadCacheInvalidation: async <T>(fn: () => Promise<T>) => fn()
}))

const { BranchSwitchCollisionError } = await import('./branch-switch-target')
const { createBranch } = await import('./create-branch')

const COMMIT_ID = 'a'.repeat(40)

describe('createBranch', () => {
  beforeEach(() => {
    validateNewBranchName.mockReset().mockResolvedValue(undefined)
    gitExecFileAsync.mockReset()
  })

  it('throws the Agent Loft branch creation error on non-collision git failures', async () => {
    gitExecFileAsync.mockRejectedValueOnce(
      Object.assign(new Error('Command failed: git branch'), { stderr: 'fatal: not a valid object' })
    )

    await expect(createBranch('/repo', 'feature/test', COMMIT_ID)).rejects.toThrow(
      "Agent Loft couldn't create the branch. Check this repository in a terminal, then try again."
    )
  })

  it('throws BranchSwitchCollisionError when the branch already exists', async () => {
    gitExecFileAsync.mockRejectedValueOnce(
      Object.assign(new Error('Command failed: git branch'), {
        stderr: "fatal: a branch named 'feature/test' already exists"
      })
    )

    await expect(createBranch('/repo', 'feature/test', COMMIT_ID)).rejects.toBeInstanceOf(
      BranchSwitchCollisionError
    )
  })
})
