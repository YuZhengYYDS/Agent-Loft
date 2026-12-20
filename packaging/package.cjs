// Assemble a desktop bundle with the native helpers and module ABIs of the pinned release.
const fs = require('node:fs')
const path = require('node:path')
const { createHash } = require('node:crypto')
const { createRequire } = require('node:module')
const { finished } = require('node:stream/promises')
const root = path.resolve(__dirname, '..')
const core = path.join(root, '.loft-core')
const asar = createRequire(path.join(core, 'package.json'))('@electron/asar')
const [resources, scratch] = process.argv.slice(2)
const archive = path.resolve(resources, 'app.asar')
const lock = require('./upstream.json')
const product = require('./product.json')

async function assemble() {
  const version = JSON.parse(asar.extractFile(archive, 'package.json'))
  const build = JSON.parse(asar.extractFile(archive, 'out/package.json'))
  if (version.version !== lock.version || build.version !== lock.version || build.commit !== lock.commit) {
    throw Error('Incompatible upstream runtime for Agent Loft')
  }
  // Keep the runtime's desktop resources and metadata. Its phone client was
  // removed from the staging tree and must not be copied from the old ASAR.
  for (const name of ['resources', 'out/package.json']) {
    fs.cpSync(path.join(archive + '.unpacked', name), path.join(scratch,name), {recursive:true})
  }
  asar.uncacheAll()
  const copy = (from, to) => fs.copyFileSync(from, path.join(scratch,to))
  for (const name of ['cli','shared','main','preload','renderer']) {
    const dest = path.join(scratch,'out',name)
    fs.rmSync(dest, {recursive:true,force:true})
    fs.cpSync(path.join(core,'out',name),dest,{recursive:true,filter:s=>!s.endsWith('.map') && !['__fixtures__','__tests__'].includes(path.basename(s))})
  }
  copy(path.join(root,'packaging','LICENSE'), 'LICENSE')
  copy(path.join(root,'packaging','ORCA-LICENSE'), 'ORCA-LICENSE')
  // The signed runtime supplies the resource tree. Replace only its shipped icons
  // with the branded sources, leaving build-only and other platform assets out.
  const icons = path.join(root, 'packaging', 'assets', 'resources')
  for (const relative of fs.readdirSync(icons, {recursive: true})) {
    const destination = path.join('resources', relative)
    const upstreamDestination = path.join(
      'resources',
      relative.replace(/(^|[\\/])loft-/, '$1orca-')
    )
    if (!fs.statSync(path.join(icons, relative)).isFile()) continue
    if (fs.existsSync(path.join(scratch, destination))) {
      copy(path.join(core, destination), destination)
    } else if (
      upstreamDestination !== destination &&
      fs.existsSync(path.join(scratch, upstreamDestination))
    ) {
      fs.unlinkSync(path.join(scratch, upstreamDestination))
      copy(path.join(core, destination), destination)
    }
  }
  Object.assign(version, {
    version: product.version,
    bin: {'agent-loft': './out/cli/index.js'},
    name: 'agent-loft', productName: 'Agent Loft', description: 'Agent Loft · Developer workbench with a pixel office',
    homepage: 'https://github.com/YuZhengYYDS/Agent-Loft', author: 'Agent Loft contributors and Orca contributors'
  })
  fs.writeFileSync(path.join(scratch,'package.json'),JSON.stringify(version,null,2)+'\n')
  Object.assign(build, { name: 'agent-loft-compiled-output', version: product.version })
  fs.writeFileSync(path.join(scratch,'out/package.json'),JSON.stringify(build,null,2)+'\n')
  const config = fs.readFileSync(path.join(core,'config/electron-builder.config.cjs'),'utf8')
  const section = config.split('  asarUnpack: [')[1].split('  ],')[0]
  const rules = [...section.matchAll(/^\s*'([^']+)'/gm)].map(match=>match[1])
    .filter(rule => !rule.startsWith('out/mobile-web/'))
  if (!rules.includes('out/renderer/**') || !rules.includes('out/cli/**')) throw Error('Missing unpack rules')
  fs.rmSync(archive+'.unpacked',{recursive:true})
  fs.unlinkSync(archive)
  // asar matches unpack against the entire input filename. Keep hidden
  // ancestors out of minimatch without opting hidden payload files into glob.
  process.chdir(scratch)
  // asar 3.4.1 returns the write stream after end(), before the last Windows write completes.
  const output = await asar.createPackageWithOptions('.',archive,{unpack:'**/{'+rules.join(',')+'}',dot:false})
  await finished(output)
  for (const entry of asar.listPackage(archive)) {
    if (/(?:^|\/)mobile-web(?:\/|$)|\.(?:apk|apks|xapk|aab|ipa)$/i.test(entry.replaceAll('\\', '/'))) {
      throw Error('Unexpected mobile payload in the desktop archive: ' + entry)
    }
  }
  for (const item of ['out/cli/index.js','out/renderer/index.html','out/main/daemon-entry.js','out/package.json']) {
    if (!fs.existsSync(path.join(archive+'.unpacked',item))) throw Error('Missing '+item)
  }
  const {headerString} = asar.getRawHeader(archive)
  for (const name of ['package.json', 'out/package.json']) {
    if (JSON.parse(asar.extractFile(archive, name)).version !== product.version) {
      throw Error('Agent Loft version mismatch in ' + name)
    }
  }
  console.log(createHash('sha256').update(headerString).digest('hex'))
}
assemble().catch(e=>{ console.error(e); process.exitCode=1 })
