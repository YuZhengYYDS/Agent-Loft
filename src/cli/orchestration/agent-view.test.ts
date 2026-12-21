import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('./recovery/orchestration-recovery-command', () => ({
  resolveOrchestrationCliExecutable: () => 'agent-loft'
}))

import { printOrchestrationReceipt } from './agent-view'

describe('orchestration next text', () => {
  afterEach(() => vi.restoreAllMocks())

  it('rewrites an old runtime’s `orca orchestration` command even when agent-loft is the executable', () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined)
    printOrchestrationReceipt(
      { id: 'r', ok: true, result: { next: 'Run `orca orchestration check --wait`' } } as never,
      { flags: new Map(), json: true } as never,
      () => ''
    )
    expect(JSON.parse(log.mock.calls[0][0] as string).result.next).toBe(
      'Run `agent-loft orchestration check --wait`'
    )
  })
})
