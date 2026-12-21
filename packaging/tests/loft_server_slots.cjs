// Executed with node --import tsx -e from the prepared core.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const { join } = require('node:path')
const {
  materializeLoftdArtifact,
  assembleLoftdArtifact
} = require('./src/main/loftd/artifact-slots/loftd-artifact-materializer.ts')
const {
  selectServeRuntime
} = require('./src/main/loftd/serve-startup/loftd-local-serve-selection.ts')
const {
  readLoftdArtifactIdentity
} = require('./src/main/loftd/artifact-slots/loftd-artifact-identity.ts')
const { ORCAD_INSTALL_MODEL } = require('./src/main/managed-server/install/remote-install-model.ts')
const [stage, home] = process.argv.slice(1)
const templateDir = join(stage, 'loftd-template')
const manifest = require(join(templateDir, 'loftd-template.json'))
// Both the detail census and the ordinary status probe call ensure on a cold tunnel.
async function verifyReadOnlyTunnels() {
  const { LoftdManagedTunnelManager } = require('./src/main/managed-server/lifecycle/loftd-managed-tunnel-manager.ts')
  for (const scenario of ['detail', 'refresh', 'resume', 'unpaired', 'reassigned']) {
    const environment = {
      id: 'env', connectionDependency: 'ssh-tunnel',
      loftdDeployment: { sshTargetId: 'ssh', sshTargetGeneration: 1, localPort: 1234, remotePort: 5678 }
    }
    const target = { id: 'ssh', generation: 1, loftdFence: { environmentId: 'env' } }
    let generation = 1
    let checks = 0
    const calls = []
    const forbidden = async () => { calls.push('remote operation'); throw Error('unexpected remote operation') }
    const connection = {
      getConnectGeneration: () => generation, exec: forbidden, writeFile: forbidden, uploadDirectory: forbidden
    }
    const manager = new LoftdManagedTunnelManager({
      getTargetStore: () => ({ getTarget: () => target }),
      getConnectionManager: () => connections,
      probeTunnel: async () => false,
      forwardManager: {
        setCallbacks() {},
        addForward: async (_id, _conn, localPort, _host, remotePort) => ({ id: 'forward', localPort, remotePort }),
        removeForwardAndWait: async () => {}
      },
      targeting: {
        resolveRemotePort: async input => {
          // A verified build used to call the installation closure supplied here.
          input.onCliDirectory?.(forbidden)
          assert.deepEqual(Object.keys(input).sort(), ['connection', 'environment', 'target'])
          return 5678
        },
        verifyIdentity: async () => {
          checks++
          if (scenario === 'reassigned') target.loftdFence.environmentId = 'other'
          return scenario === 'unpaired' ? { verdict: 'unpaired', detail: 'offline' } : { verdict: 'verified' }
        }
      }
    })
    const connections = {
      connect: async () => connection, getConnection: () => connection,
      reconnect: async () => { generation++ }, getState: () => ({ status: 'connected' })
    }
    if (scenario === 'detail' || scenario === 'refresh') {
      // Stop at the tunnel boundary before serving checks or any real socket request.
      const stop = new Error('offline tunnel checked')
      const mock = (path, exports) => {
        const id = require.resolve(path)
        require.cache[id] = { id, filename: id, loaded: true, exports }
      }
      const lifecycle = './src/main/managed-server/lifecycle/'
      const ipc = './src/main/ipc/runtime-environments/managed-loftd/'
      mock(lifecycle + 'loftd-managed-tunnel.ts', {
        ensureLoftdManagedTunnel: async () => {
          await manager.ensure(environment)
          throw stop
        }
      })
      if (scenario === 'detail') {
        const { collectManagedTerminalCensus } = require(lifecycle + 'loftd-terminal-census-client.ts')
        await collectManagedTerminalCensus(home, environment, { active: 'old', activatedAt: '2026-01-01' })
      } else {
        mock('./src/shared/remote-runtime/host-store/runtime-environment-store.ts', {
          resolveEnvironment: async () => environment
        })
        mock(ipc + 'runtime-environment-recipe-vm-wake.ts', { prepareRecipeVm: async () => ({}) })
        const { resolveManagedRuntimeEnvironment } = require(ipc + 'runtime-environment-managed-tunnel.ts')
        await assert.rejects(resolveManagedRuntimeEnvironment(home, environment.id), err => err === stop)
      }
      assert.equal(checks, 1, scenario)
    }
    if (scenario === 'unpaired' || scenario === 'reassigned') {
      await assert.rejects(manager.ensure(environment), scenario === 'unpaired' ? /offline/ : /superseded/)
    } else {
      await manager.ensure(environment)
      await manager.ensure(environment)
      assert.equal(checks, 1, 'reuse')
      if (scenario === 'resume') {
        await manager.recoverAfterHostResume({ attempts: 1, timeoutMs: 50, resolveEnvironment: () => environment })
      }
    }
    assert.equal(checks, scenario === 'resume' ? 2 : 1, scenario)
    assert.deepEqual(calls, [], scenario)
  }
}

// The serving process sees a local PTY. Exercise both argv delivery and the later paste path.
async function verifyManagedDispatch() {
  const { win32 } = require('node:path')
  const { setAppEnvironment } = require('./src/shared/app-lifecycle/app-environment.ts')
  const { createNodeServiceEnvironment } = require('./src/main/backend/node-service-environment.ts')
  const { resolveLoftdMachineHome } = require('./src/main/managed-server/install/loftd-remote-context.ts')
  const { getRemoteHostPlatform } = require('./src/main/ssh/remote-host/ssh-remote-platform.ts')
  const { prependLoftCliDirToChildPath } = require('./src/main/cli/launchers/orca-cli-child-path.ts')
  const { resolveRuntimeTerminalOrchestrationCliTarget } = require('./src/main/runtime/orchestration/workers/launch/orchestration-cli-command.ts')
  const { buildWindowsDispatchBriefPointerForTarget } = require('./src/main/runtime/orchestration/workers/launch/dispatch-brief-delivery.ts')
  const { resolveWindowsWorkerStartupPrompt } = require('./src/main/runtime/rpc/methods/orchestration/worker/start/launch/windows-worker-startup-prompt.ts')
  const { buildDispatchPreamble } = require('./src/main/runtime/orchestration/workers/launch/worker-dispatch-preamble.ts')
  const { getLoftDispatchBriefPointerDispatchId } = require('./src/shared/orchestration/workers/dispatch-brief-pointer.ts')
  const { planStartupWithPromptCandidate } = require('./src/shared/agent-launch/startup/startup-line-prompt-carry.ts')
  const { tokenizeStartupCommand } = require('./src/shared/agent-launch/startup/tui-agent-startup-shell.ts')
  const { userDataDir } = await resolveLoftdMachineHome(
    { host: getRemoteHostPlatform('win32-x64') }, true, 'C:\\Users\\Test User'
  )
  assert.equal(userDataDir, 'C:/Users/Test User/.agent-loft')
  const login = win32.dirname(userDataDir.replaceAll('/', '\\'))
  const id = 'ctx_7a1e3c9b4d2f'
  const slot = Symbol.for('orca.host.appEnvironment')
  const saved = globalThis[slot]
  const platform = Object.getOwnPropertyDescriptor(process, 'platform')
  const target = (connectionId = null, isWsl = false) => resolveRuntimeTerminalOrchestrationCliTarget('worker', {
    resolvePtyId: () => 'pty', getPty: () => ({ connectionId, isWsl, worktreeId: 'repo' })
  })
  const pointer = () => buildWindowsDispatchBriefPointerForTarget(id, target(), false)
  const preamble = t => buildDispatchPreamble({
    ...t, workerHandle: 'worker', coordinatorHandle: 'parent', taskId: 'task', dispatchId: id, taskSpec: 'offline'
  })
  const repo = { id: 'repo', path: 'C:\\repo', connectionId: null }
  const runtime = { requireStore: () => ({
    getSettings: () => ({}), getRepo: () => repo, getRepos: () => [repo],
    getWorktreeMeta: () => undefined, getAllWorktreeMeta: () => ({})
  }) }
  try {
    Object.defineProperty(process, 'platform', { value: 'win32' })
    const host = { isPackaged: () => true, getPath: name => name === 'home' ? login : userDataDir }
    setAppEnvironment(createNodeServiceEnvironment(host).environment)
    assert.match(pointer(), /`agent-loft orchestration brief --dispatch ctx_7a1e3c9b4d2f`/)
    assert.equal(target().managedTerminal, undefined)
    for (const root of [userDataDir, win32.join(login, '.orca')]) {
      const active = win32.join(root, 'cli', 'launcher', 'agent-loft.exe')
      setAppEnvironment(createNodeServiceEnvironment({
        ...host, getPath: name => name === 'home' ? login : root, getCliLauncherPath: () => active
      }).environment)
      const env = { AGENT_LOFT_CLI_COMMAND: 'C:/outside.exe' }
      prependLoftCliDirToChildPath(env, { userDataPath: root, isPackaged: true, platform: 'win32' })
      assert.equal(env.AGENT_LOFT_CLI_COMMAND, active)
      assert.equal(env.AGENT_LOFT_USER_DATA_PATH.replaceAll('/', '\\'), root.replaceAll('/', '\\'))
      assert.equal(target().runsOnNativeWindows, true)
      assert.equal(target().managedTerminal, true)
      assert.equal(target(null, true).managedTerminal, undefined)
      assert.equal(target(null, true).cliCommand, 'agent-loft')
      const first = pointer()
      const startup = await resolveWindowsWorkerStartupPrompt({
        runtime, dispatchId: id, agent: 'claude', mode: { mode: 'terminal' }, reusesTerminal: false,
        retainedChat: false, resolvedWorktree: { id: 'repo::C:\\repo', repoId: 'repo' }, devMode: false
      })
      assert.equal(startup, first)
      assert.equal(getLoftDispatchBriefPointerDispatchId(first), id)
      assert.ok(!first.includes(login) && !first.includes('\n'))
      const setup = preamble(target()).split('```powershell\n')[1].split('\n```')[0]
      assert.ok(preamble(target('ssh')).includes(setup))
      assert.ok(first.includes(';& $p orchestration brief --dispatch ' + id + '`'))
      assert.match(first, /agent-loft.exe.*-band 1024/)
      assert.ok(!first.includes('GetFileSystemEntries'))
      assert.ok(first.includes('$env:AGENT_LOFT_USER_DATA_PATH.Replace'))
      for (const key of ['AGENT_LOFT_USER_DATA_PATH', 'AGENT_LOFT_CLI_COMMAND']) {
        assert.ok(setup.includes("$env:" + key + ".Replace('/','\\')"))
      }
      assert.match(setup, /OrdinalIgnoreCase/)
      assert.match(setup, /GetFileSystemEntries.*agent-loft\.exe.*\$loftCli=\$active/)
      assert.match(setup, /ReparsePoint.*ReparsePoint/)
      for (const shell of ['powershell', 'cmd']) {
        const offered = planStartupWithPromptCandidate({
          agent: 'claude', cmdOverrides: {}, platform: 'win32', shell, suppressStartupUpdatePrompt: true
        }, first, { provesAgentInFront: true })
        assert.equal(offered.promptCarried, true, shell + ' ' + first.length)
        const parsed = tokenizeStartupCommand(offered.plan.launchCommand, shell)
        assert.ok(parsed.ok && parsed.tokens.includes(first), shell)
      }
    }
    // A pane that survived a 1.7.x handover still names orca.exe, which the server keeps as a forwarder.
    setAppEnvironment({ ...host, getCliLauncherPath: () => win32.join(userDataDir, 'cli', 'bin', 'orca.exe') })
    const old = pointer()
    assert.match(old, /GetFileSystemEntries.*orca\.exe.*-band 1024/)
    assert.equal(getLoftDispatchBriefPointerDispatchId(old), id)
    // A pane that named the 1.7.x agent-loft.exe in cli\bin keeps working.
    setAppEnvironment({ ...host, getCliLauncherPath: () => win32.join(userDataDir, 'cli', 'bin', 'agent-loft.exe') })
    assert.equal(getLoftDispatchBriefPointerDispatchId(pointer()), id)
    const primary = win32.join(userDataDir, 'cli', 'launcher', 'agent-loft.exe')
    setAppEnvironment({ ...host, getCliLauncherPath: () => primary })
    assert.ok(pointer().includes("'cli','launcher'"))
    assert.ok(!pointer().includes('orca.exe'))
    assert.equal(getLoftDispatchBriefPointerDispatchId(pointer()), id)
    for (const dir of [login + '/.other', login + '/x/../.orca', '/outside']) {
      setAppEnvironment({ ...host, getPath: k => k === 'home' ? login : dir,
        getCliLauncherPath: () => dir + '/cli/launcher/agent-loft.exe' })
      assert.throws(pointer, /Missing managed Windows CLI/)
    }
    for (const path of ['C:/outside/agent-loft.exe', userDataDir + '/cli/launcher/../launcher/agent-loft.exe', null]) {
      setAppEnvironment({ ...host, getCliLauncherPath: () => path })
      assert.throws(pointer, /Missing managed Windows CLI/)
    }
    setAppEnvironment({ ...host, getCliLauncherPath: () => '/home/test/.orca/cli/bin/agent-loft' })
    Object.defineProperty(process, 'platform', { value: 'linux' })
    assert.equal(target().managedTerminal, true)
    assert.equal(preamble(target()), preamble(target('ssh')))
  } finally {
    Object.defineProperty(process, 'platform', platform)
    globalThis[slot] = saved
  }
}

function verifyRemoteCli(home, primary) {
  const { spawnSync } = require('node:child_process')
  const { buildDispatchPreamble } = require('./src/main/runtime/orchestration/workers/launch/worker-dispatch-preamble.ts')
  const { resolveRuntimeTerminalOrchestrationCliTarget } = require('./src/main/runtime/orchestration/workers/launch/orchestration-cli-command.ts')
  const target = resolveRuntimeTerminalOrchestrationCliTarget('worker', {
    resolvePtyId: () => 'pty',
    getPty: () => ({ connectionId: 'ssh-1', isWsl: false, worktreeId: 'test' })
  })
  assert.equal(target.cliCommand, primary)
  const brief = buildDispatchPreamble({
    ...target, workerHandle: 'worker', coordinatorHandle: 'parent',
    taskId: 'task', dispatchId: 'dispatch', taskSpec: 'offline'
  })
  const setup = brief.split('```sh\n')[1].split('\n```')[0]
  const line = brief.split('\n').find(line => line.includes(' orchestration ask --from')).trim()
  assert.equal(line, '"${AGENT_LOFT_CLI_COMMAND:-agent-loft}" orchestration ask --from worker --question "<your question>"')
  const global = fs.mkdtempSync(join(home, 'global-'))
  for (const cmd of ['orca', primary]) {
    fs.writeFileSync(join(global, cmd), '#!/bin/sh\necho unexpected >> "$LOG"\n', { mode: 0o700 })
  }
  const cases = [
    [['orca'], 'orca', 0],
    [['orca', primary], primary, 0],
    [[primary], primary, 0],
    [[], null, 127],
    [['orca', primary], primary, 42],
    [['orca'], null, 127, 'outside'],
    [['orca'], null, 127, 'symlink']
  ]
  // Servers before 1.7.1 export ORCA_*; later ones export AGENT_LOFT_*. Each ignores the other set.
  for (const [prefix, stray] of [['ORCA_', 'AGENT_LOFT_'], ['AGENT_LOFT_', 'ORCA_']])
  for (const folder of ['bin', 'launcher'])
  for (const [names, expected, code, invalid] of cases) {
    // The 1.8.0 folder holds only agent-loft; orca lives in the 1.7.x folder.
    if (folder === 'launcher' && (names.includes('orca'))) continue
    const root = fs.mkdtempSync(join(home, "server ' $HOME; "))
    const data = join(root, names.length === 2 ? '.orca-abcdef01' : '.orca')
    const bin = join(data, 'cli', folder)
    fs.mkdirSync(bin, { recursive: true })
    const log = join(root, 'calls')
    for (const name of names) {
      fs.writeFileSync(join(bin, name), `#!/bin/sh
echo "${name} $# $6" >> "$LOG"
exit ${name === primary ? code : 0}
`, { mode: 0o700 })
    }
    if (invalid === 'symlink') fs.symlinkSync(join(global, primary), join(bin, primary))
    const snapshot = () => fs.readdirSync(bin).map(name => [name, fs.readFileSync(join(bin, name), 'utf8')])
    const before = snapshot()
    fs.chmodSync(bin, 0o500)
    try {
      const result = spawnSync('/bin/sh', ['-c', setup + '\n' + line], {
        env: {
          HOME: root, PATH: global, LOG: log,
          [`${prefix}USER_DATA_PATH`]: data, [`${prefix}CLI_BIN_DIR`]: bin,
          [`${prefix}CLI_COMMAND`]: invalid === 'outside' ? join(global, 'orca') : join(bin, names[0] || 'orca'),
          [`${stray}CLI_COMMAND`]: join(global, primary)
        }
      })
      assert.equal(result.status, code, result.stderr.toString())
      if (expected) assert.equal(fs.readFileSync(log, 'utf8'), `${expected} 6 <your question>\n`)
      else assert.ok(!fs.existsSync(log))
      assert.deepEqual(snapshot(), before)
    } finally {
      fs.chmodSync(bin, 0o700)
    }
  }
}

async function verify() {
  const cacheRoot = join(home, 'loftd-artifacts')
  const targets = Object.keys(manifest.targets)
  const stale = structuredClone(manifest)
  stale.commonSha256['out/mobile-web/manifest.json'] = '0'.repeat(64)
  await assert.rejects(
    assembleLoftdArtifact({ templateDir, cacheRoot, target: 'darwin-arm64', manifest: stale }),
    /Unexpected mobile assets/
  )
  for (const target of targets) {
    const slot = await materializeLoftdArtifact(target, {
      templateDir,
      cacheRoot,
      trustVerificationRecord: target.startsWith('linux-')
    })
    const checked = await materializeLoftdArtifact(target, { templateDir, cacheRoot })
    assert.equal(checked, slot)
    assert.equal(fs.existsSync(join(slot, 'out/mobile-web')), false)
    assert.equal(await readLoftdArtifactIdentity(slot), require('node:path').basename(slot))
    const [os, arch] = target.split('-')
    for (const file of ORCAD_INSTALL_MODEL.requiredArtifacts({ os, arch }, target)) {
      assert.ok(!file.includes('mobile-web') && fs.existsSync(join(slot, file)), file)
    }
  }
  process.env.AGENT_LOFT_USER_DATA = home
  process.argv[1] = join(templateDir, 'loftd.js')
  const {
    prepareLoftdCliLauncher,
    getLoftdCliLauncherPath
  } = require('./src/main/loftd/serve-startup/loftd-cli-launcher.ts')
  const { stampLoftdAppVersion } = require('./src/main/loftd/host-runtime/loftd-host-adapters.ts')
  const {
    resolveTerminalOrchestrationCliCommand
  } = require('./src/main/runtime/orchestration/workers/launch/orchestration-cli-command.ts')
  const { PRODUCT_VERSION, UPSTREAM_VERSION } = require('./src/shared/loft-build.ts')
  stampLoftdAppVersion()
  assert.equal(process.env.AGENT_LOFT_APP_VERSION, UPSTREAM_VERSION)
  const primary = resolveTerminalOrchestrationCliCommand({})
  assert.equal(primary, 'agent-loft')
  await verifyManagedDispatch()
  verifyRemoteCli(home, primary)
  await prepareLoftdCliLauncher()
  assert.equal(getLoftdCliLauncherPath(), join(home, 'cli/launcher', primary))
  // A fresh profile gets no orca on the PATH folder and no 1.7.x folder at all.
  assert.deepEqual(fs.readdirSync(join(home, 'cli/launcher')), [primary])
  assert.equal(fs.existsSync(join(home, 'cli/bin')), false)
  const version = require('node:child_process').execFileSync(
    join(home, 'cli/launcher', primary),
    ['--version'],
    { encoding: 'utf8' }
  )
  assert.equal(version.trim(), PRODUCT_VERSION)
  // An upgraded host keeps its 1.7.x forwarders, refreshed, for panes that outlive the handover.
  fs.mkdirSync(join(home, 'cli/bin'))
  fs.writeFileSync(join(home, 'cli/bin/orca'), 'stale')
  await prepareLoftdCliLauncher()
  assert.deepEqual(fs.readdirSync(join(home, 'cli/bin')), ['orca'])
  assert.equal(
    require('node:child_process').execFileSync(join(home, 'cli/bin/orca'), ['--version'], { encoding: 'utf8' }).trim(),
    PRODUCT_VERSION
  )
  const result = await selectServeRuntime({
    env: { AGENT_LOFT_SERVE_RUNTIME: 'orcad' },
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
  // These module fakes live only until this test process exits.
  await verifyReadOnlyTunnels()
}
verify().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
