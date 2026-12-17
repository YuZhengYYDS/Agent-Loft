// Executed with node --import tsx -e from the prepared core.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const { join } = require('node:path')
const {
  materializeOrcadArtifact,
  assembleOrcadArtifact
} = require('./src/main/orcad/artifact-slots/orcad-artifact-materializer.ts')
const {
  selectServeRuntime
} = require('./src/main/orcad/serve-startup/orcad-local-serve-selection.ts')
const {
  readOrcadArtifactIdentity
} = require('./src/main/orcad/artifact-slots/orcad-artifact-identity.ts')
const { ORCAD_INSTALL_MODEL } = require('./src/main/managed-server/install/remote-install-model.ts')
const [stage, home] = process.argv.slice(1)
const templateDir = join(stage, 'orcad-template')
const manifest = require(join(templateDir, 'orcad-template.json'))
async function verify() {
  const cacheRoot = join(home, 'orcad-artifacts')
  const targets = Object.keys(manifest.targets)
  const stale = structuredClone(manifest)
  stale.commonSha256['out/mobile-web/manifest.json'] = '0'.repeat(64)
  await assert.rejects(
    assembleOrcadArtifact({ templateDir, cacheRoot, target: 'darwin-arm64', manifest: stale }),
    /Unexpected mobile assets/
  )
  for (const target of targets) {
    const slot = await materializeOrcadArtifact(target, {
      templateDir,
      cacheRoot,
      trustVerificationRecord: target.startsWith('linux-')
    })
    const checked = await materializeOrcadArtifact(target, { templateDir, cacheRoot })
    assert.equal(checked, slot)
    assert.equal(fs.existsSync(join(slot, 'out/mobile-web')), false)
    assert.equal(await readOrcadArtifactIdentity(slot), require('node:path').basename(slot))
    const [os, arch] = target.split('-')
    for (const file of ORCAD_INSTALL_MODEL.requiredArtifacts({ os, arch }, target)) {
      assert.ok(!file.includes('mobile-web') && fs.existsSync(join(slot, file)), file)
    }
  }
  process.env.ORCA_USER_DATA = home
  process.argv[1] = join(templateDir, 'orcad.js')
  const {
    prepareOrcadCliLauncher,
    getOrcadCliLauncherPath
  } = require('./src/main/orcad/serve-startup/orcad-cli-launcher.ts')
  const { stampOrcadAppVersion } = require('./src/main/orcad/host-runtime/orcad-host-adapters.ts')
  const {
    resolveTerminalOrchestrationCliCommand
  } = require('./src/main/runtime/orchestration/workers/launch/orchestration-cli-command.ts')
  const { PRODUCT_VERSION, UPSTREAM_VERSION } = require('./src/shared/loft-build.ts')
  stampOrcadAppVersion()
  assert.equal(process.env.ORCA_APP_VERSION, UPSTREAM_VERSION)
  const legacy = resolveTerminalOrchestrationCliCommand({
    connectionId: 'legacy',
    isWsl: false,
    worktreeId: 'test'
  })
  assert.equal(legacy, 'orca')
  await prepareOrcadCliLauncher()
  assert.equal(getOrcadCliLauncherPath(), join(home, 'cli/bin', legacy))
  for (const cmd of [legacy, 'agent-loft']) {
    const result = require('node:child_process').execFileSync(
      join(home, 'cli/bin', cmd),
      ['--version'],
      { encoding: 'utf8' }
    )
    assert.equal(result.trim(), PRODUCT_VERSION)
  }
  // An older SSH host exposes only the compatibility launcher. Linux desktops
  // outside the managed terminal must avoid GNOME's executable of the same name.
  const legacyBin = join(home, 'legacy-bin')
  fs.mkdirSync(legacyBin)
  fs.symlinkSync(getOrcadCliLauncherPath(), join(legacyBin, 'orca'))
  fs.symlinkSync('/bin/sh', join(legacyBin, 'sh'))
  const oldVersion = require('node:child_process').execFileSync(legacy, ['--version'], {
    env: { ...process.env, PATH: legacyBin },
    encoding: 'utf8'
  })
  assert.equal(oldVersion.trim(), PRODUCT_VERSION)
  assert.equal(
    resolveTerminalOrchestrationCliCommand({
      connectionId: null,
      isWsl: false,
      hostPlatform: 'linux',
      skipLinuxRename: false,
      worktreeId: 'test'
    }),
    'orca-ide'
  )
  const result = await selectServeRuntime({
    env: { ORCA_SERVE_RUNTIME: 'orcad' },
    platform: 'darwin',
    userDataPath: home,
    templateDirs: [templateDir],
    hostTarget: () => 'darwin-arm64',
    materializeRuntime: async () => {
      throw Error('offline pin')
    }
  })
  assert.equal(result.kind, 'electron')
  assert.match(result.reason, /offline pin/)
  console.log(result)
}
verify().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
