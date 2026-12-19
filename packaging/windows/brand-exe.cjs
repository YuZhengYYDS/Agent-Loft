// Replace PE resources before any signing. Never carry the upstream publisher signature over.
const fs = require('node:fs')
const path = require('node:path')
const { createRequire } = require('node:module')
const core = path.resolve(__dirname, '../../.loft-core')
const { NtExecutable, NtExecutableResource, Resource, Data } =
  createRequire(path.join(core, 'package.json'))('resedit')
const { version } = require('../product.json')
const app = process.argv[2]
const name = 'Agent Loft'
const file = name + '.exe'
const original = path.join(app, 'Orca.exe')
const executable = NtExecutable.from(fs.readFileSync(original), { ignoreCert: true })
const resources = NtExecutableResource.from(executable)
const versions = Resource.VersionInfo.fromEntries(resources.entries)
const groups = Resource.IconGroupEntry.fromEntries(resources.entries)
if (versions.length !== 1 || groups.length !== 1) throw Error('Unexpected Windows runtime resources')
const [metadata] = versions
for (const language of metadata.getAllLanguagesForStringValues()) {
  if (metadata.getStringValues(language).ProductName !== 'Orca') throw Error('Unexpected product')
  metadata.setStringValues(language, {
    CompanyName: 'Agent Loft contributors', ProductName: name, FileDescription: name,
    InternalName: name, OriginalFilename: file,
    LegalCopyright: 'Agent Loft contributors. Built on Orca © 2026 Lovecast Inc.'
  })
}
metadata.setFileVersion(version)
metadata.setProductVersion(version)
metadata.outputToResourceEntries(resources.entries)
const icons = Data.IconFile.from(fs.readFileSync(path.join(core, 'resources/build/icon.ico')))
Resource.IconGroupEntry.replaceIconsForResource(
  resources.entries, groups[0].id, groups[0].lang, icons.icons.map(icon => icon.data)
)
resources.outputResource(executable)
fs.writeFileSync(path.join(app, file), Buffer.from(executable.generate()), { flag: 'wx' })
fs.renameSync(path.join(app, 'Orca_wer.dll'), path.join(app, name + '_wer.dll'))
fs.unlinkSync(original)
