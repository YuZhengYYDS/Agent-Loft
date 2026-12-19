// Run with Node 24 and the pinned .loft-core dependencies.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { spawnSync } = require('node:child_process')
const { createRequire } = require('node:module')
const { finished } = require('node:stream/promises')
const studio = path.resolve(__dirname, '..')
const modules = path.resolve(studio, '../.loft-core/node_modules')
const asar = createRequire(path.join(modules, '../package.json'))('@electron/asar')
const root = fs.mkdtempSync(path.resolve('package-test-'))
const write = (file, data = '') => {
  fs.mkdirSync(path.dirname(file), {recursive: true})
  fs.writeFileSync(file, data)
}

async function test() {
  const out = path.join(root, '.loft-core/out')
  for (const file of ['cli/index.js','main/daemon-entry.js','renderer/index.html','shared/a','preload/a',
    'cli/.env','cli/.git/config','cli/.cache/token','cli/__tests__/a','cli/__fixtures__/a','cli/a.map']) {
    write(path.join(out, file))
  }
  fs.symlinkSync(modules, path.join(root, '.loft-core/node_modules'),
    process.platform === 'win32' ? 'junction' : 'dir')
  write(path.join(root, '.loft-core/config/electron-builder.config.cjs'),
    "  asarUnpack: [\n    'out/renderer/**',\n    'out/cli/**',\n    'out/main/**',\n    'out/package.json',\n  ],")
  fs.mkdirSync(path.join(root, 'packaging/assets/resources'), {recursive:true})
  for (const file of ['packaging/LICENSE','packaging/ORCA-LICENSE','packaging/product.json','packaging/upstream.json','packaging/package.cjs']) {
    fs.copyFileSync(path.join(studio,'..',file), path.join(root,file))
  }
  for (const name of ['plain','.parent/build','build/.output','with spaces','missing']) {
    const archive = path.join(name, 'resources/app.asar')
    const lock = require('../upstream.json')
    write('input/package.json', JSON.stringify(lock))
    write('input/out/package.json', JSON.stringify(lock))
    fs.mkdirSync(path.dirname(archive), {recursive:true})
    await finished(await asar.createPackage('input',archive))
    write(archive+'.unpacked/out/package.json',JSON.stringify(lock))
    write(archive+'.unpacked/resources/icon')
    write(archive+'.unpacked/resources/.env')
    if (name === 'missing') fs.unlinkSync(path.join(out,'cli/index.js'))
    const result = spawnSync(process.execPath,['packaging/package.cjs',path.dirname(archive),path.join(name,'asar')],{encoding:'utf8'})
    if (name === 'missing') {
      assert.notEqual(result.status,0)
      assert.match(result.stderr,/Missing out\/cli\/index.js/)
    } else {
      assert.equal(result.status,0,result.stderr)
      assert.match(result.stdout,/^[a-f0-9]{64}\s*$/)
      assert.ok(fs.statSync(archive+'.unpacked/out/cli/index.js').isFile())
      assert.doesNotMatch(asar.listPackage(archive).join('\n').replaceAll('\\', '/'),/\/\.|__tests__|__fixtures__|\.map/)
    }
    console.log('passed',name)
  }
}

process.chdir(root)
test().finally(()=>{process.chdir(studio); fs.rmSync(root,{recursive:true,force:true})})
