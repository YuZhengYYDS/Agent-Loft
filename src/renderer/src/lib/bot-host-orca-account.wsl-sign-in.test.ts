// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { RuntimeRpcCallError } from '@/runtime/rpc/calls/runtime-rpc-result'
import { useAppStore } from '@/store'
import {
  isTerminalSignInWaitError,
  signInWaitRetryDelayMs,
  validateBotHostApprovalUrl
} from './bot-host-orca-account-browser'

afterEach(() => {
  vi.unstubAllGlobals()
  useAppStore.setState({ orcaProfileAuthStatus: null })
})

describe('validateBotHostApprovalUrl', () => {
  it('refuses non-Orca or spoofed URLs under both default and configured origins', () => {
    for (const configuredOrigin of [undefined, 'https://auth-staging.onorca.dev']) {
      for (const hostileUrl of [
        'http://login.onorca.dev/device?code=ABCD-1234',
        'https://login.onorca.dev@evil.example/device',
        'https://login.onorca.dev.evil.example/device',
        'https://auth-staging.onorca.dev.evil.example/device',
        'https://evil.example/https://login.onorca.dev/device',
        'javascript:alert(1)',
        'file:///C:/Windows/System32/calc.exe',
        ''
      ]) {
        const result = validateBotHostApprovalUrl(hostileUrl, configuredOrigin)
        expect(result.ok, `expected ${hostileUrl} to be rejected`).toBe(false)
        if (!result.ok) {
          expect(result.error).toBeTruthy()
        }
      }
    }
  })
})

describe('sign-in wait retry bounds', () => {
  it('treats stopped, unavailable, and inactive-flow errors as terminal and caps transient backoff', () => {
    const idleStopped = new RuntimeRpcCallError({
      id: '1',
      ok: false,
      error: { code: 'runtime_idle_stopped', message: 'Host idle stopped' }
    })
    const unavailable = new RuntimeRpcCallError({
      id: '2',
      ok: false,
      error: { code: 'remote_runtime_unavailable', message: 'Host disconnected' }
    })
    const transient = new RuntimeRpcCallError({
      id: '3',
      ok: false,
      error: { code: 'timeout', message: 'Timed out' }
    })

    expect(isTerminalSignInWaitError(idleStopped)).toBe(true)
    expect(isTerminalSignInWaitError(unavailable)).toBe(true)
    expect(
      isTerminalSignInWaitError(new Error('This sign-in is no longer active in this client.'))
    ).toBe(true)
    expect(isTerminalSignInWaitError(transient)).toBe(false)

    expect(signInWaitRetryDelayMs(1)).toBe(2_000)
    expect(signInWaitRetryDelayMs(2)).toBe(4_000)
    expect(signInWaitRetryDelayMs(3)).toBe(8_000)
    expect(signInWaitRetryDelayMs(4)).toBeNull()
  })
})
