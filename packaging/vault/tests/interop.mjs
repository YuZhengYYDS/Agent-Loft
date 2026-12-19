// Only the synthetic test harness uses this file. The native migrator is not loaded.
import { randomBytes, createHash } from 'node:crypto'
import { writeFileSync, readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
registerHooks({
  resolve(specifier, context, next) {
    return next(['../../shared/loft-build', './loft-recovery'].includes(specifier) ? specifier + '.ts' : specifier, context)
  }
})
const { readLocalKey, seal, unseal } = await import('../../../.loft-core/src/main/host/local-vault.ts')
const dir = process.env.TMPDIR
const key = readLocalKey(dir)
const encrypted = readFileSync(dir + '/linear-token.enc')
const value = unseal(key, encrypted)
if (createHash('sha256').update(value).digest('hex') !== readFileSync(dir + '/proof','utf8')) {
  throw new Error('native verification failed')
}
writeFileSync(dir + '/node-value',seal(key,randomBytes(30).toString('hex')),{mode:0o600,flag:'wx'})
