// Run via node --import tsx -e from the freshly patched core, in a disposable profile.
const fs = require('node:fs')
const { join } = require('node:path')
const assert = require('node:assert/strict')
const [stage, old] = process.argv.slice(1)
const pins = require('./src/main/plugins/bootstrap/loft-bundles.json')
const {
  bootstrapBundledPlugins,
  isBundledPluginKey
} = require('./src/main/plugins/bootstrap/plugin-bundled-bootstrap.ts')
const {
  approveBundledContentPlugins
} = require('./src/main/plugins/bootstrap/plugin-bundled-approval.ts')
const {
  migrateBundledPreferences
} = require('./src/main/plugins/bootstrap/loft-plugin-preferences.ts')
const {
  pluginInstallTrustError
} = require('./src/main/plugins/installation/plugin-install-trust.ts')
const {
  installPluginFromLocalPath,
  readPluginLockfile
} = require('./src/main/plugins/installation/plugin-install.ts')
const {
  clearRemovedPluginSettings
} = require('./src/main/plugins/installation/plugin-removal-settings.ts')
const {
  getUserPluginsDir,
  discoverPlugins
} = require('./src/main/plugins/discovery/plugin-discovery.ts')
const { pluginMarketplaceSchema } = require('./src/shared/plugins/catalog/plugin-marketplace.ts')
const root = join(stage, 'plugins/launch')
const userDataPath = join(stage, 'profile')
const hostVersion = '1.4.312'
const pluginsDir = getUserPluginsDir(userDataPath)
const github = pins.find((p) => p.pluginKey.endsWith('github-vscode-theme'))
const vscode = pins.find((p) => p.pluginKey.endsWith('default-themes'))
const recipe = pins.find((p) => p.pluginKey.endsWith('multipass-recipes'))
const original = { root: join(old, 'plugins/launch'), userDataPath, hostVersion }
const custom = 'example.custom'
const before = 'plugin:' + github.legacyKey + '/github-dark-default'
const after = 'plugin:' + github.pluginKey + '/github-dark-default'
const config = {
  disabledPlugins: [vscode.legacyKey, custom],
  pluginAppThemeDark: before,
  editorThemeDark: before,
  editorThemeLight: 'plugin:' + custom + '/light',
  terminalThemeDark: before,
  terminalPluginPalettes: [{ id: before, colors: { background: '#0d1117' } }],
  pluginConsents: { [github.legacyKey]: 'old', [custom]: 'keep' },
  pluginExternalHostGrants: { [github.legacyKey]: ['old'], [custom]: ['keep'] }
}
const settingsFile = join(userDataPath, 'settings.json')
fs.mkdirSync(userDataPath, { recursive: true })
fs.writeFileSync(settingsFile, JSON.stringify(config))
const store = {
  getSettings: () => JSON.parse(fs.readFileSync(settingsFile, 'utf8')),
  updateSettings: (updates) => {
    Object.assign(config, updates)
    fs.writeFileSync(settingsFile, JSON.stringify(config))
  }
}
const options = {
  root,
  userDataPath,
  hostVersion,
  migratePreferences: (from, to) => {
    migrateBundledPreferences(store, from, to)
    return true
  },
  beforeRetire: (key) => clearRemovedPluginSettings(store, key)
}
async function check() {
  assert.deepEqual(
    pluginMarketplaceSchema.parse(require(join(root, 'orca-marketplace.json'))).plugins,
    []
  )
  assert.equal((await bootstrapBundledPlugins(original)).installed.length, 2)
  const sourcePath = join(stage, 'custom')
  fs.mkdirSync(sourcePath)
  fs.writeFileSync(
    join(sourcePath, 'agent-loft-plugin.json'),
    JSON.stringify({
      manifestVersion: 1,
      publisher: 'example',
      id: 'custom',
      name: 'Custom',
      version: '1.0.0',
      engines: { orca: '>=1.0.0' },
      pluginApi: 1,
      capabilities: []
    })
  )
  const user = await installPluginFromLocalPath({ sourcePath, pluginsDir, hostVersion })
  assert.equal(user.ok, true, JSON.stringify(user))
  const customLock = (await readPluginLockfile(pluginsDir)).plugins[custom]
  assert.ok(customLock)
  const first = await bootstrapBundledPlugins(options)
  assert.deepEqual(first.errors, [])
  assert.deepEqual(
    first.installed,
    pins.map((p) => p.pluginKey)
  )
  assert.deepEqual(first.retired.sort(), [github.legacyKey, vscode.legacyKey].sort())
  assert.deepEqual(config.disabledPlugins, [vscode.pluginKey, custom])
  for (const field of ['pluginAppThemeDark', 'editorThemeDark', 'terminalThemeDark'])
    assert.equal(config[field], after)
  assert.equal(config.editorThemeLight, 'plugin:' + custom + '/light')
  assert.deepEqual(config.terminalPluginPalettes, [
    { id: after, colors: { background: '#0d1117' } }
  ])
  assert.deepEqual(config.pluginConsents, { [custom]: 'keep' })
  assert.deepEqual(config.pluginExternalHostGrants, { [custom]: ['keep'] })
  assert.deepEqual(store.getSettings(), config)
  const next = await bootstrapBundledPlugins({
    ...options,
    migratePreferences: () => assert.fail('no legacy installation remains')
  })
  assert.deepEqual(next.unchanged, first.installed)
  assert.deepEqual(next.errors, [])
  assert.deepEqual((await readPluginLockfile(pluginsDir)).plugins[custom], customLock)
  const discovered = await discoverPlugins({ pluginsDir, hostVersion, devPluginPaths: [] })
  const findValidPlugin = (key) => discovered.find((plugin) => plugin.pluginKey === key)
  for (const { pluginKey, contentHash } of pins) {
    const source = { kind: 'bundled', bundleId: pluginKey }
    assert.equal(await isBundledPluginKey(root, pluginKey), true)
    assert.equal(findValidPlugin(pluginKey).contentHash, contentHash)
    assert.equal(pluginInstallTrustError(pluginKey, source, contentHash), null)
    assert.ok(pluginInstallTrustError(pluginKey, source, '0'.repeat(64)))
    assert.ok(
      pluginInstallTrustError(pluginKey, { kind: 'local-path', path: sourcePath }, contentHash)
    )
    assert.ok(
      pluginInstallTrustError(pluginKey, { kind: 'bundled', bundleId: custom }, contentHash)
    )
  }
  const forged = 'yuzhengyyds.anything'
  assert.ok(
    pluginInstallTrustError(forged, { kind: 'bundled', bundleId: forged }, github.contentHash)
  )
  const approved = []
  const approval = {
    pluginKeys: first.installed,
    findValidPlugin,
    readConsentState: () => ({ consents: {}, disabledPlugins: config.disabledPlugins }),
    approve: async (key) => approved.push(key)
  }
  await approveBundledContentPlugins(approval)
  assert.deepEqual(approved, [github.pluginKey])
  await approveBundledContentPlugins({
    ...approval,
    findValidPlugin: (key) => ({ ...findValidPlugin(key), contentHash: 'unverified' })
  })
  assert.deepEqual(approved, [github.pluginKey])
  assert.ok(findValidPlugin(recipe.pluginKey).manifest.contributes.vmRecipes.length)
  const clone = await installPluginFromLocalPath({
    pluginsDir: getUserPluginsDir(join(stage, 'clone')),
    sourcePath: join(root, github.pluginKey),
    hostVersion
  })
  assert.equal(clone.ok, false)
  assert.match(clone.error, /exact bundled plugin release/)
  const modified = join(stage, 'modified')
  await bootstrapBundledPlugins({ ...original, userDataPath: modified })
  const originalReadme = join(
    getUserPluginsDir(modified),
    github.legacyKey,
    github.legacyHash,
    'README.md'
  )
  fs.appendFileSync(originalReadme, 'user changes')
  const kept = await bootstrapBundledPlugins({
    ...options,
    userDataPath: modified,
    migratePreferences: (key) => key !== vscode.legacyKey
  })
  assert.ok(!kept.installed.includes(github.pluginKey))
  assert.deepEqual(kept.retired, [])
  assert.match(fs.readFileSync(originalReadme, 'utf8'), /user changes$/)

  const localFile = join(pluginsDir, github.pluginKey, github.contentHash, 'README.md')
  fs.appendFileSync(localFile, 'local edits')
  const retained = await bootstrapBundledPlugins(options)
  assert.ok(!retained.installed.includes(github.pluginKey))
  assert.ok(!retained.unchanged.includes(github.pluginKey))
  assert.match(fs.readFileSync(localFile, 'utf8'), /local edits$/)

  // A blocked or tampered replacement must not retire the original or rewrite preferences.
  const fresh = join(stage, 'blocked')
  await bootstrapBundledPlugins({ ...original, userDataPath: fresh })
  fs.appendFileSync(join(root, github.pluginKey, 'README.md'), 'altered')
  const changed = []
  const failed = await bootstrapBundledPlugins({
    ...options,
    userDataPath: fresh,
    blockedPluginReason: (key) => (key === vscode.pluginKey ? 'blocked' : null),
    migratePreferences: (key) => {
      changed.push(key)
      return true
    }
  })
  assert.equal(failed.errors.length, 2)
  assert.deepEqual(changed, [])
  assert.deepEqual(failed.retired, [])
  const index = join(root, 'bundled-plugins.json')
  const altered = JSON.parse(fs.readFileSync(index, 'utf8'))
  altered.plugins[0].contentHash = '0'.repeat(64)
  fs.writeFileSync(index, JSON.stringify(altered))
  await assert.rejects(bootstrapBundledPlugins(options), /unexpected Agent Loft bundle/)
}
check().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
