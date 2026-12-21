import { expect, it } from 'vitest'
import {
  AskParams,
  CheckParams
} from '../../../../../shared/rpc-contract/orchestration/orchestration-params'
import { legacyCliCommand } from './orchestration-legacy-operation'

// 1.6.5 rejected ask/check from the macOS agent-loft launcher and composed bare `orca` commands there.
it('accepts the agent-loft launcher and never composes `orca` on macOS', () => {
  expect(
    AskParams.safeParse({ question: 'q', compatibilityCliCommand: 'agent-loft' }).success
  ).toBe(true)
  expect(CheckParams.safeParse({ compatibilityCliCommand: 'agent-loft' }).success).toBe(true)
  expect(legacyCliCommand(undefined, 'darwin')).toBe('agent-loft')
  expect(legacyCliCommand(undefined, 'linux')).toBe('agent-loft')
  expect(legacyCliCommand('agent-loft', 'linux')).toBe('agent-loft')
})
