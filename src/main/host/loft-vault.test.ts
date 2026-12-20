import { describe, expect, it, vi } from 'vitest'
import { randomBytes } from 'node:crypto'
import { mkdtempSync, rmSync, readFileSync, readdirSync, mkdirSync, writeFileSync } from 'node:fs'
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
vi.mock('@agent-loft/process-host', () => ({ runProcess: hooks.run }))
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
    writeFileSync(join(root,'linear-token.enc'), Buffer.concat([Buffer.from('v10'), randomBytes(32)]))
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

describe('local-only profile preflight', () => {
  function fake(root:string, temp:string, packaged:boolean) {
    let current = root
    return {
      isPackaged:packaged,
      getPath:(name:string) => name === 'temp' ? temp : name === 'appData' ? join(temp,'apps') : current,
      setPath:(_name:string,value:string) => { current=value },
      on:vi.fn()
    }
  }
  it.each([['custom',true],['trial',true],['dev',false]] as const)('persists and isolates %s across restarts',(id,packaged) => {
    const temp = mkdtempSync(join(tmpdir(),'loft-case-'))
    try {
      const root=join(temp,id)
      mkdirSync(root,{mode:0o700})
      const first=fake(root,temp,packaged)
      prepareVault(first as never)
      expect(first.getPath('userData')).toBe(root)
      const value=randomBytes(22).toString('hex')
      const cipher=vault.encryptString(value)
      writeFileSync(join(root,'linear-token.enc'),cipher)
      writeFileSync(join(root,'orca-data.json'),'{}')
      const stale=join(root,'orca-data.json.bak.1')
      const broken=randomBytes(20)
      writeFileSync(stale,broken)
      const other=join(temp,'other')
      mkdirSync(other,{mode:0o700})
      prepareVault(fake(other,temp,packaged) as never)
      expect(()=>vault.decryptString(cipher)).toThrow()
      const next=fake(root,temp,packaged)
      prepareVault(next as never)
      expect(next.getPath('userData')).toBe(root)
      expect(vault.decryptString(readFileSync(join(root,'linear-token.enc'))) === value).toBe(true)
      expect(readFileSync(stale).equals(broken)).toBe(true)
      expect(hooks.run).not.toHaveBeenCalled()
    } finally { rmSync(temp,{recursive:true,force:true}) }
  })
  it('isolates legacy non-default stores across restart and simulated exit saves',()=>{
    const temp=mkdtempSync(join(tmpdir(),'loft-case-'))
    const warn=vi.spyOn(console,'warn').mockImplementation(()=>{})
    try {
      const root=join(temp,'custom')
      mkdirSync(root,{mode:0o700})
      const original=Buffer.concat([Buffer.from('v10'),randomBytes(32)])
      writeFileSync(join(root,'linear-token.enc'),original)
      for (let i=0;i<2;i++) {
        const host=fake(root,temp,true)
        prepareVault(host as never)
        expect(host.getPath('userData')).not.toBe(root)
        writeFileSync(join(host.getPath('userData'),'linear-token.enc'),vault.encryptString(randomBytes(12).toString('hex')))
        expect(readdirSync(root)).toEqual(['linear-token.enc'])
        expect(readFileSync(join(root,'linear-token.enc')).equals(original)).toBe(true)
      }
      expect(warn.mock.calls.every(([message])=>message.includes('不会合并') && message.includes('原版本'))).toBe(true)
    } finally { warn.mockRestore();rmSync(temp,{recursive:true,force:true}) }
  })
})

it('checks sqlite credentials before creating a key and preserves the original database',()=>{
  const root=mkdtempSync(join(tmpdir(),'loft-db-'))
  const warn=vi.spyOn(console,'warn').mockImplementation(()=>{})
  try {
    const path=join(root,'profile-state.db')
    const sqlite=process.getBuiltinModule('node:sqlite') as typeof import('node:sqlite')
    const db=new sqlite.DatabaseSync(path)
    db.exec('CREATE TABLE profile_state_documents(domain TEXT,payload TEXT)')
    db.prepare('INSERT INTO profile_state_documents VALUES (?,?)').run('settings',JSON.stringify({
      httpProxyUrl: Buffer.concat([Buffer.from('v10'),randomBytes(32)]).toString('base64')
    }))
    db.close()
    const before=readFileSync(path)
    const setPath=vi.fn()
    prepareVault({isPackaged:false,getPath:()=>root,setPath,on:vi.fn()} as never)
    expect(setPath).toHaveBeenCalledTimes(2)
    expect(readFileSync(path).equals(before)).toBe(true)
    expect(readdirSync(root)).not.toContain('.loft-vault')
  } finally { warn.mockRestore();rmSync(root,{recursive:true,force:true}) }
})

it('runs the same vault gate before profile capture in desktop and serve mode',()=>{
  const source=readFileSync(join(process.cwd(),'src/main/startup/main-process-preflight.ts'),'utf8')
  const gate=source.indexOf('\n  prepareVault(app)')
  expect(gate).toBeGreaterThan(source.indexOf('configureDevUserDataPath(isDev)'))
  for (const operation of ['setAppEnvironment(new','initDataPath()', 'startEventLoopDelayProbe(', 'acquireProfileStateRuntimeAdmission(', 'initializeBrowserIdentityModeStore(', 'initLoftProfilePaths(']) {
    expect(source.indexOf(operation)).toBeGreaterThan(gate)
  }
})

it.runIf(process.platform === 'darwin')('isolates the default profile on native load failure and signals recovery in hidden-title windows',()=>{
  const temp=mkdtempSync(join(tmpdir(),'loft-default-'))
  const root=join(temp,'Agent Loft')
  const warn=vi.spyOn(console,'warn').mockImplementation(()=>{})
  try {
    expect(process.resourcesPath).toBeUndefined()
    mkdirSync(root,{mode:0o700})
    const before=Buffer.concat([Buffer.from('v10'),randomBytes(32)])
    const file=join(root,'linear-token.enc')
    writeFileSync(file,before)
    for (let i=0;i<2;i++) {
      let current=root
      const on=vi.fn()
      prepareVault({isPackaged:true,getPath:(name:string)=>name==='userData'?current:temp,
        setPath:(_name:string,path:string)=>{current=path},on} as never)
      expect(current).not.toBe(root)
      const webContents={on:vi.fn(),getURL:()=> 'file:///test/index.html',insertCSS:vi.fn(async()=> 'id')}
      on.mock.calls[0][1](null,{on:vi.fn(),setTitle:vi.fn(),webContents})
      webContents.on.mock.calls[0][1]()
      expect(webContents.insertCSS).toHaveBeenCalledWith(expect.stringContaining('--retry-loft-credentials'))
      writeFileSync(join(current,'linear-token.enc'),vault.encryptString(randomBytes(18).toString('hex')))
      expect(readFileSync(file).equals(before)).toBe(true)
    }
  } finally {warn.mockRestore();rmSync(temp,{recursive:true,force:true})}
})
