import { enableRecovery } from './loft-recovery'
import { BUNDLE_ID } from '../../shared/loft-build'
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'
import { readdirSync, renameSync, rmSync, closeSync, constants, fstatSync, lstatSync, mkdirSync, mkdtempSync, openSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { LEGACY_DATA_FILE } from '../../shared/legacy/orca-persisted-names'
import { createRequire } from 'node:module'
import type { App } from 'electron'

const prefix = Buffer.from([65, 76, 70, 1])
let master: Buffer | undefined
export const localWarning = 'Other processes running as this user can read the local encryption key.'

export function readLocalKey(root: string): Buffer {
  const dir = join(root, '.loft-vault')
  const stat = lstatSync(dir)
  if (!stat.isDirectory() || stat.uid !== process.getuid?.() || (stat.mode & 0o7777) !== 0o700) {
    throw new Error('local_vault_permissions')
  }
  const fd = openSync(join(dir, 'key'), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  try {
    const file = fstatSync(fd)
    if (!file.isFile() || file.nlink !== 1 || file.uid !== stat.uid || file.size !== 64 || (file.mode & 0o7777) !== 0o600) {
      throw new Error('local_vault_key')
    }
    const data = readFileSync(fd)
    const key = data.subarray(0, 32)
    if (!createHash('sha256').update(key).digest().equals(data.subarray(32))) {
      throw new Error('local_vault_integrity')
    }
    return key
  } finally {
    closeSync(fd)
  }
}

function inspectLocalProfile(root: string, temp: string, key?: Buffer): void {
  const fail = (): never => { throw new Error('local_vault_recovery_required') }
  function stat(path: string) {
    const info = lstatSync(path, { throwIfNoEntry: false })
    if (info && (info.uid !== process.getuid?.() || info.isSymbolicLink())) fail()
    return info
  }
  function children(path: string): string[] {
    const info = stat(path)
    if (!info) return []
    if (!info.isDirectory()) fail()
    return readdirSync(path).filter(name => !name.startsWith('.')).map(name => join(path, name))
  }
  function bytes(path: string): Buffer | undefined {
    const info = stat(path)
    if (!info) return
    if (!info.isFile() || info.nlink !== 1 || info.size > 536870912) fail()
    const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
    try {
      const opened = fstatSync(fd)
      if (opened.ino !== info.ino || opened.dev !== info.dev || opened.nlink !== 1) fail()
      return readFileSync(fd)
    } finally { closeSync(fd) }
  }
  function inspect(data: Buffer): void {
    if (data.subarray(0,3).toString('ascii') === 'v10') fail()
    if (data.subarray(0,3).toString('ascii') === 'ALF') {
      if (!key) return fail()
      unseal(key, data)
    }
  }
  function encoded(value: unknown): void {
    if (typeof value === 'string') {
      const blob = value.split(':').at(-1) ?? ''
      if (/^(djEw|QUxG)/.test(blob)) inspect(Buffer.from(blob,'base64'))
    } else if (value && typeof value === 'object') {
      for (const item of Object.values(value)) encoded(item)
    }
  }
  function profile(doc: Record<string,unknown>): void {
    const settings = doc.settings as Record<string,unknown> | undefined
    for (const field of ['httpProxyUrl','opencodeSessionCookie','opencodeGoApiKey']) encoded(settings?.[field])
    encoded((doc.ui as Record<string,unknown> | undefined)?.browserKagiSessionLink)
    if (Array.isArray(doc.sshPtyConsumerRecoveries)) {
      for (const row of doc.sshPtyConsumerRecoveries) encoded(row?.ownerLease)
    }
  }
  function store(path: string): void {
    const data = bytes(path)
    if (!data?.length) return
    if (data[0] === 65 || data[0] === 118) inspect(data)
    const text = data.toString('utf8').trim()
    if (text.startsWith('{')) encoded(JSON.parse(text))
    else encoded(text)
  }
  function database(file: Buffer, path: string): void {
    if (stat(path+'-journal')) fail()
    const scratch = mkdtempSync(join(temp,'loft-check-'))
    try {
      const copy = join(scratch,'profile-state.db')
      writeFileSync(copy,file,{ mode:0o600, flag:'wx' })
      const wal = bytes(path+'-wal')
      if (wal) writeFileSync(copy+'-wal',wal,{ mode:0o600, flag:'wx' })
      const sqlite = process.getBuiltinModule('node:sqlite') as typeof import('node:sqlite')
      const db = new sqlite.DatabaseSync(copy,{readOnly:true})
      try {
        db.exec('PRAGMA trusted_schema=OFF')
        for (const row of db.prepare("SELECT domain,payload FROM profile_state_documents WHERE domain IN ('settings','ui','sshPtyConsumerRecoveries')").all()) {
          profile({ [String(row.domain)]: JSON.parse(String(row.payload)) })
        }
      } finally { db.close() }
    } finally { rmSync(scratch,{recursive:true,force:true}) }
  }
  if (!stat(root)?.isDirectory() || stat(join(root,'.loft-vault','transaction'))) fail()
  for (const folder of [root,...children(join(root,'profiles'))]) {
    if (!stat(folder)?.isDirectory()) fail()
    const db = join(folder,'profile-state.db')
    const active = bytes(db)
    if (active) database(active,db)
    const json = join(folder,LEGACY_DATA_FILE)
    const primary = bytes(json)
    if (primary?.length) profile(JSON.parse(primary.toString('utf8')))
    if (!primary?.length && !active) {
      for (let i = 0; i <= 5; i++) {
        const data = bytes(json+'.bak.'+i)
        if (data?.length) profile(JSON.parse(data.toString('utf8')))
      }
    }
    store(join(folder,'account-session.json.enc'))
    for (const sub of ['browser-session-cookies','browser-session-cookies/route-partitions','browser-passwords']) {
      for (const file of children(join(folder,sub))) if (file.endsWith('.json')) store(file)
    }
  }
  for (const name of ['linear-token.enc','bitbucket-credential.enc','mcp-server-set-key.sealed','openai-speech-token.enc','project-secret-bindings.json','deepseek-api-key.enc','openai-compatible-speech-provider.enc','opencode-go-api-key.enc','zcode-plan-api-key.enc','minimax-session-cookie.enc','minimax-api-key.enc','composio-api-key.enc']) store(join(root,name))
  for (const sub of ['linear-tokens','jira-tokens','google','google/accounts','telegram','lark','antigravity-chat','antigravity-accounts','plugins-data','bot-tool-credentials']) {
    for (const file of children(join(root,sub))) {
      if (sub === 'plugins-data') {
        if (stat(file)?.isDirectory()) store(join(file,'secrets.json.enc'))
      } else if (sub === 'antigravity-accounts') {
        if (basename(file) === 'vault') store(file)
        if (basename(file).startsWith('wsl-')) store(join(file,'vault'))
      } else if (file.endsWith('.enc') || (sub === 'bot-tool-credentials' && file.endsWith('.json'))) store(file)
    }
  }
}

// No native provider or keychain capability on non-default roots.
function localOnly(root: string, temp: string): Buffer {
  const dir = join(root,'.loft-vault')
  const marker = join(root,'.loft-vault-initialized')
  mkdirSync(root, {recursive:true, mode:0o700})
  const info = lstatSync(root)
  if (!info.isDirectory() || info.uid !== process.getuid?.() || (info.mode & 0o022)) throw new Error('local_vault_permissions')
  const key = lstatSync(dir,{throwIfNoEntry:false}) ? readLocalKey(root) : undefined
  if (!key && lstatSync(marker,{throwIfNoEntry:false})) throw new Error('local_vault_key')
  inspectLocalProfile(root,temp,key)
  if (!key) {
    const staged = mkdtempSync(join(root,'.loft-key-'))
    try {
      const fresh = randomBytes(32)
      writeFileSync(join(staged,'key'),Buffer.concat([fresh,createHash('sha256').update(fresh).digest()]),{mode:0o600,flag:'wx',flush:true})
      renameSync(staged,dir)
    } finally { rmSync(staged,{recursive:true,force:true}) }
  }
  if (!lstatSync(marker,{throwIfNoEntry:false})) writeFileSync(marker,'',{mode:0o600,flag:'wx',flush:true})
  return readLocalKey(root)
}

export function prepareVault(app: App): void {
  const root = app.getPath('userData')
  const official = app.isPackaged && process.platform === 'darwin' &&
    (BUNDLE_ID as string) === 'com.yuzheng.agentloft.studio' && root === join(app.getPath('appData'), 'Agent Loft')
  if (!official) {
    try {
      master = localOnly(root, app.getPath('temp'))
      return
    } catch {
      // Never try the default application's migration provider here.
    }
  } else {
    try {
      mkdirSync(root, { recursive: true, mode: 0o700 })
      const load = createRequire(join(process.resourcesPath, 'app.asar', 'package.json'))
      if (load(join(process.resourcesPath, 'LoftVault.node')) === true) {
        master = readLocalKey(root)
        return
      }
    } catch {
      // Never forward a native exception, path, input or ciphertext to logs.
    }
  }
  // Do not open the original profile in a degraded host. Autosaves cannot modify its stores.
  const isolated = mkdtempSync(join(app.getPath('temp'), 'loft-recovery-'))
  const dir = join(isolated, '.loft-vault')
  mkdirSync(dir, { mode: 0o700 })
  const key = randomBytes(32)
  writeFileSync(join(dir, 'key'), Buffer.concat([key, createHash('sha256').update(key).digest()]), {
    flag: 'wx', mode: 0o600, flush: true
  })
  master = readLocalKey(isolated)
  app.setPath('userData', isolated)
  app.setPath('sessionData', isolated)
  if (process.env.AGENT_LOFT_USER_DATA_PATH ?? process.env.ORCA_USER_DATA_PATH) {
    process.env.AGENT_LOFT_USER_DATA_PATH = process.env.ORCA_USER_DATA_PATH = isolated
  }
  if (process.env.AGENT_LOFT_DEV_USER_DATA_PATH ?? process.env.ORCA_DEV_USER_DATA_PATH) {
    process.env.AGENT_LOFT_DEV_USER_DATA_PATH = process.env.ORCA_DEV_USER_DATA_PATH = isolated
  }
  if (official) { enableRecovery(isolated) }
  const title = 'Agent Loft · 临时会话，原数据保留，本次改动不会合并。' + (official
    ? '退出后用 --retry-loft-credentials 重试。缺失密钥需先恢复原备份。'
    : '请退出并恢复原目录配套密钥，旧凭据请用原版本和原配置访问。此目录不支持钥匙串迁移。')
  console.warn(title)
  app.on('browser-window-created', (_event, window) => {
    window.setTitle(title)
    // macOS hides the native title bar. Keep the warning visible in the desktop surface.
    window.webContents.on('did-finish-load', () => {
      const url = window.webContents.getURL()
      if (!url.startsWith('file:') && !url.startsWith('http://localhost:') && !url.startsWith('http://127.0.0.1:')) return
      void window.webContents.insertCSS(
        'body:not([data-loft-recovery])::after{content:' + JSON.stringify(title) +
        ';position:fixed;bottom:0;left:0;right:0;padding:4px 12px;background:#713600;color:white;' +
        'font:13px/1.4 system-ui;text-align:center;z-index:2147483647;pointer-events:none}'
      ).catch(() => {})
    })
    window.on('page-title-updated', (event) => { event.preventDefault(); window.setTitle(title) })
  })
}

function installed(): Buffer {
  if (!master) throw new Error('secrets_unavailable: local vault')
  return master
}

export function seal(key: Buffer, value: string): Buffer {
  const nonce = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, nonce)
  cipher.setAAD(prefix)
  return Buffer.concat([prefix, nonce, cipher.update(value, 'utf8'), cipher.final(), cipher.getAuthTag()])
}

export function unseal(key: Buffer, data: Buffer): string {
  if (data.length < 32 || !data.subarray(0, 4).equals(prefix)) throw new Error('secrets_unseal_failed')
  const cipher = createDecipheriv('aes-256-gcm', key, data.subarray(4, 16))
  cipher.setAAD(prefix)
  cipher.setAuthTag(data.subarray(-16))
  return Buffer.concat([cipher.update(data.subarray(16, -16)), cipher.final()]).toString('utf8')
}

const available = (): boolean => { installed(); return true }
const encrypt = (text: string): Buffer => seal(installed(), text)
const decrypt = (data: Buffer): string => unseal(installed(), data)
const encryptAsync = async (text: string): Promise<Buffer> => encrypt(text)
const decryptAsync = async (data: Buffer): Promise<{result: string; shouldReEncrypt: boolean}> =>
  ({ result: decrypt(data), shouldReEncrypt: false })
export const guardedSafeStorage = {
  isEncryptionAvailable: available,
  isAsyncEncryptionAvailable: async () => available(),
  isStrictAsyncEncryptionAvailable: async () => available(),
  encryptString: encrypt, decryptString: decrypt,
  encryptStringAsync: encryptAsync, decryptStringAsync: decryptAsync,
  encryptStringStrictAsync: encryptAsync, decryptStringStrictAsync: decryptAsync
}
