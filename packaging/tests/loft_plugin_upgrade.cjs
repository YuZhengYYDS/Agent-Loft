// Run via node --import tsx -e from the freshly patched core, in a disposable profile.
const fs = require('node:fs')
const { basename, join } = require('node:path')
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
const { LEGACY_PLUGIN_CATALOG_FILES } = require('./src/shared/plugins/catalog/plugin-catalog.ts')
const {
  writePluginLockfile
} = require('./src/main/plugins/installation/plugin-install-lockfile-store.ts')
const {
  writePluginCurrentPointer
} = require('./src/main/plugins/installation/plugin-current-pointer.ts')
const { hashPluginTree } = require('./src/main/plugins/artifacts/plugin-content-hash.ts')
const {
  LEGACY_PLUGIN_SDK_NAME,
  LEGACY_PLUGIN_MANIFEST_FILE
} = require('./src/shared/legacy/orca-persisted-names.ts')
const { PLUGIN_ENGINES_KEY } = require('./src/shared/plugins/manifest/plugin-sdk-names.ts')
const [PLUGIN_MANIFEST_FILE] = require('./src/shared/project-file-paths.ts').manifestFiles
const root = join(stage, 'plugins/launch')
const userDataPath = join(stage, 'profile')
const hostVersion = '1.4.312'
const pluginsDir = getUserPluginsDir(userDataPath)
const github = pins.find((p) => p.pluginKey.endsWith('github-vscode-theme'))
const vscode = pins.find((p) => p.pluginKey.endsWith('default-themes'))
const recipe = pins.find((p) => p.pluginKey.endsWith('multipass-recipes'))
const oldRoot = join(old, 'plugins/launch')
const custom = 'example.custom'
const before = `plugin:${github.legacyKey}/github-dark-default`
const after = `plugin:${github.pluginKey}/github-dark-default`
const config = {
  disabledPlugins: [vscode.legacyKey, custom],
  pluginAppThemeDark: before,
  editorThemeDark: before,
  editorThemeLight: `plugin:${custom}/light`,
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
// 1.8.0 cannot install old-API plugins, so write the installs older releases left behind,
// under the 1.7.x tree-hash domain they used.
async function seed(profile, editions) {
  const dir = getUserPluginsDir(profile)
  const lock = await readPluginLockfile(dir)
  for (const { pluginKey, tree } of editions) {
    const hashed = await hashPluginTree(tree, { legacyDomain: true })
    assert.ok(hashed.ok)
    fs.cpSync(tree, join(dir, pluginKey, hashed.hash), { recursive: true })
    await writePluginCurrentPointer(join(dir, pluginKey), hashed.hash)
    const source = { kind: 'bundled', bundleId: pluginKey }
    lock.plugins[pluginKey] = {
      pluginKey,
      version: '1.0.0',
      source,
      resolvedCommit: null,
      contentHash: hashed.hash,
      consentFingerprint: 'old',
      installedAt: 1
    }
  }
  await writePluginLockfile(dir, lock)
}
const seedOriginal = (profile) =>
  seed(
    profile,
    require(join(oldRoot, 'bundled-plugins.json')).plugins.map((entry) => ({
      pluginKey: entry.pluginKey,
      tree: join(oldRoot, entry.path)
    }))
  )
/** The 1.7.x edition: upstream files with the 1.8.0 README and a manifest of the old version and engines key. */
function previousEdition(pin, manifestFilename = PLUGIN_MANIFEST_FILE) {
  const tree = join(
    stage,
    manifestFilename === PLUGIN_MANIFEST_FILE ? 'previous' : 'previous-orca-manifest',
    pin.pluginKey
  )
  fs.cpSync(join(root, pin.pluginKey), tree, { recursive: true })
  // 1.7.x shipped upstream's other files as is; 1.8.0 fixes the recipe's VM name.
  fs.cpSync(join(oldRoot, pin.legacyKey), tree, {
    recursive: true,
    filter: (path) => !['README.md', LEGACY_PLUGIN_MANIFEST_FILE].includes(basename(path))
  })
  const file = join(tree, PLUGIN_MANIFEST_FILE)
  const meta = JSON.parse(fs.readFileSync(file, 'utf8'))
  meta.version = '1.0.1'
  meta.engines = { [LEGACY_PLUGIN_SDK_NAME]: meta.engines[PLUGIN_ENGINES_KEY] }
  const target = join(tree, manifestFilename)
  if (target !== file) {
    fs.unlinkSync(file)
  }
  fs.writeFileSync(target, `${JSON.stringify(meta, null, 2)}\n`)
  return { pluginKey: pin.pluginKey, tree }
}

async function check() {
  for (const file of LEGACY_PLUGIN_CATALOG_FILES) {
    assert.equal(fs.existsSync(join(root, file)), false, file)
  }
  for (const entry of require(join(oldRoot, 'bundled-plugins.json')).plugins) {
    assert.ok(fs.existsSync(join(oldRoot, entry.path, LEGACY_PLUGIN_MANIFEST_FILE)))
  }
  await seedOriginal(userDataPath)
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
      engines: { 'agent-loft': '>=1.0.0' },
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
  for (const field of ['pluginAppThemeDark', 'editorThemeDark', 'terminalThemeDark']) {
    assert.equal(config[field], after)
  }
  assert.equal(config.editorThemeLight, `plugin:${custom}/light`)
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
  await seedOriginal(modified)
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

  // An intact 1.7.x edition (old plugin API) upgrades in place; a modified one is kept.
  const previous = join(stage, 'previous-profile')
  const editions = pins.map((pin) => previousEdition(pin))
  for (const [i, edition] of editions.entries()) {
    const legacy = await hashPluginTree(edition.tree, { legacyDomain: true })
    assert.equal(pins[i].previousHashes[0], legacy.hash)
  }
  await seed(previous, editions)
  const edited = join(
    getUserPluginsDir(previous),
    recipe.pluginKey,
    recipe.previousHashes[0],
    'README.md'
  )
  fs.appendFileSync(edited, 'local edits')
  const upgraded = await bootstrapBundledPlugins({ ...options, userDataPath: previous })
  assert.deepEqual(upgraded.errors, [])
  assert.deepEqual(upgraded.installed, [github.pluginKey, vscode.pluginKey])
  const upgradedLock = (await readPluginLockfile(getUserPluginsDir(previous))).plugins
  assert.equal(upgradedLock[github.pluginKey].contentHash, github.contentHash)
  assert.equal(upgradedLock[recipe.pluginKey].contentHash, recipe.previousHashes[0])
  assert.match(fs.readFileSync(edited, 'utf8'), /local edits$/)

  // An intact pre-rename 1.0.1 edition (orca-plugin.json, Dec 2026) also upgrades in place.
  const preRename = join(stage, 'pre-rename-profile')
  const preRenameEditions = pins.map((pin) => previousEdition(pin, LEGACY_PLUGIN_MANIFEST_FILE))
  for (const [i, edition] of preRenameEditions.entries()) {
    const legacy = await hashPluginTree(edition.tree, { legacyDomain: true })
    assert.equal(pins[i].previousHashes[2], legacy.hash)
  }
  await seed(preRename, preRenameEditions)
  const preRenameUpgraded = await bootstrapBundledPlugins({ ...options, userDataPath: preRename })
  assert.deepEqual(preRenameUpgraded.errors, [])
  assert.deepEqual(
    preRenameUpgraded.installed,
    pins.map((p) => p.pluginKey)
  )
  const preRenameLock = (await readPluginLockfile(getUserPluginsDir(preRename))).plugins
  for (const pin of pins) {
    assert.equal(preRenameLock[pin.pluginKey].contentHash, pin.contentHash)
  }

  // A blocked or tampered replacement must not retire the original or rewrite preferences.
  const fresh = join(stage, 'blocked')
  await seedOriginal(fresh)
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
