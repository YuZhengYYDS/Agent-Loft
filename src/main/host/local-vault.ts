import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'
import { closeSync, constants, fstatSync, lstatSync, mkdirSync, mkdtempSync, openSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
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

export function prepareVault(app: App): void {
  const root = app.getPath('userData')
  if (app.isPackaged && process.platform === 'darwin' && root === join(app.getPath('appData'), 'Agent Loft')) {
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
  console.warn('[credentials] Temporary profile. Restart with --retry-loft-credentials to retry migration.')
  app.on('browser-window-created', (_event, window) => {
    const title = 'Agent Loft · Temporary profile · Retry with --retry-loft-credentials'
    window.setTitle(title)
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
