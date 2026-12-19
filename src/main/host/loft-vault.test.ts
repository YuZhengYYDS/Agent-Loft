import { describe, expect, it, vi } from 'vitest'
import { randomBytes } from 'node:crypto'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { seal, unseal, prepareVault, guardedSafeStorage as vault } from './local-vault'
import { readCursorAuthSession } from '../rate-limits/providers/cursor/cursor-auth'
import { CursorKeychainPrompt } from '../rate-limits/providers/cursor/cursor-keychain-prompt'
import { readClaudeOAuthCredentials } from '../rate-limits/providers/claude/claude-oauth-credentials'
import { readAntigravityMacOSCredentialPresence } from '../antigravity/native-macos-credentials'
import { createDesktopSecretsHost } from './desktop-secrets-host'

const hooks = vi.hoisted(() => ({
  read: vi.fn(() => { throw new Error('unexpected lookup') }),
  run: vi.fn(() => { throw new Error('unexpected process') })
}))
vi.mock('electron', () => ({ get safeStorage() { throw new Error('unexpected safe storage') } }))
vi.mock('../macos-keychain/generic-password', () => ({ readKeychainPassword: hooks.read, execSecurityCommand: hooks.run }))
vi.mock('@orca/process-host', () => ({ runProcess: hooks.run }))
vi.mock('../foreign-sqlite-readers/foreign-sqlite-reader-spawn', () => ({ readCursorDesktopProfile: async () => ({ status: 'missing' }) }))

it('authenticates version, nonce, ciphertext and tag', () => {
  const key = randomBytes(32)
  const value = randomBytes(29).toString('hex')
  const cipher = seal(key, value)
  expect(unseal(key, cipher) === value).toBe(true)
  expect(seal(key, value).equals(cipher)).toBe(false)
  for (const i of [0, 3, 6, 17, cipher.length - 1]) {
    const bad = Buffer.from(cipher)
    bad[i] ^= 1
    expect(() => unseal(key, bad)).toThrow()
  }
  expect(() => unseal(randomBytes(32), cipher)).toThrow()
})

it('uses only local crypto for diagnostics, async, sync and backend in recovery', async () => {
  const root = mkdtempSync(join(tmpdir(),'loft-case-'))
  const log = vi.spyOn(console,'warn').mockImplementation(() => {})
  try {
    prepareVault({isPackaged:false, getPath:()=>root, setPath:vi.fn(),on:vi.fn()} as never)
    const value = randomBytes(23).toString('hex')
    expect(vault.isEncryptionAvailable()).toBe(true)
    expect((await vault.decryptStringStrictAsync(vault.encryptString(value))).result === value).toBe(true)
    const host = createDesktopSecretsHost()
    expect((await host.status()).sealing.kind).toBe('host-key')
    for (const format of [undefined,'electron-sync']) {
      const sealed = await host.seal({plaintext:value,format})
      expect((await host.unseal({...sealed,format})).plaintext === value).toBe(true)
    }
    expect(JSON.stringify(log.mock.calls).includes(value)).toBe(false)
  } finally { log.mockRestore(); rmSync(root,{recursive:true,force:true}) }
})

describe.skipIf(process.platform !== 'darwin')('third party access', () => {
  it('keeps authorization pending without launching a keychain reader', async () => {
    const root = mkdtempSync(join(tmpdir(),'loft-case-'))
    const paths = {cliAuthPath:join(root,'auth'),cliConfigPath:join(root,'config'),desktopStateDbPath:join(root,'db')}
    try {
      expect((await readClaudeOAuthCredentials({credentialsFileConfigDir:root})).unavailable).toBe(true)
      expect((await readCursorAuthSession(paths)).status).toBe('error')
      expect(await readAntigravityMacOSCredentialPresence()).toBe('timeout')
      expect(hooks.read).not.toHaveBeenCalled()
      expect(hooks.run).not.toHaveBeenCalled()
      const token = randomBytes(8).toString('hex')+'.'+Buffer.from(JSON.stringify({sub:randomBytes(8).toString('hex')})).toString('base64url')
      writeFileSync(paths.cliAuthPath,JSON.stringify({accessToken:token}),{mode:0o600})
      expect((await readCursorAuthSession(paths)).status).toBe('ok')
      expect(hooks.read).not.toHaveBeenCalled()
      const prompt = new CursorKeychainPrompt(new AbortController().signal)
      expect((await readCursorAuthSession({...paths,prompt})).status).toBe('ok')
      expect(hooks.read).toHaveBeenCalledTimes(1)
      expect((await readCursorAuthSession(paths)).status).toBe('ok')
      expect(hooks.read).toHaveBeenCalledTimes(1)
    } finally { rmSync(root,{recursive:true,force:true}) }
  })
})
