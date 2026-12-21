import { cp, mkdir, mkdtemp, rm } from 'node:fs/promises'
import { execFile } from 'node:child_process'
import { tmpdir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { promisify } from 'node:util'
import assert from 'node:assert/strict'

const execFileAsync = promisify(execFile)

function readAppDirArg(argv) {
  const explicit = argv.find((arg) => arg.startsWith('--app-dir='))
  if (explicit) {
    return explicit.slice('--app-dir='.length)
  }
  if (process.platform === 'darwin') {
    return 'dist/mac-arm64/Agent Loft.app'
  }
  if (process.platform === 'win32') {
    return 'dist/win-unpacked'
  }
  return 'dist/linux-unpacked'
}

function getPackagedCliPath(appDir) {
  if (process.platform === 'darwin' || appDir.endsWith('.app')) {
    return join(appDir, 'Contents', 'Resources', 'bin', 'agent-loft')
  }
  if (process.platform === 'win32') {
    return join(appDir, 'resources', 'bin', 'agent-loft.exe')
  }
  return join(appDir, 'resources', 'bin', 'agent-loft')
}

const appDir = resolve(readAppDirArg(process.argv.slice(2)))
const tempRoot = await mkdtemp(join(tmpdir(), 'agent-loft-packaged-cli-smoke-'))
const copiedAppDir = join(tempRoot, basename(appDir))

let smokeFailure = null
try {
  await cp(appDir, copiedAppDir, { recursive: true, verbatimSymlinks: true })
  const cliPath = getPackagedCliPath(copiedAppDir)
  // `agent hooks` runs the profile migrations, so give the CLI a throwaway home and profile.
  const home = join(tempRoot, 'home')
  const userData = join(tempRoot, 'user-data')
  await mkdir(home)
  await mkdir(userData)
  // Inherited Agent Loft variables (a session CLI handoff, a pairing code) would reach another install.
  const inherited = Object.entries(process.env).filter(
    ([name]) => !name.startsWith('AGENT_LOFT_') && !name.startsWith('ORCA_')
  )
  const env = {
    ...Object.fromEntries(inherited),
    NODE_PATH: '',
    HOME: home,
    USERPROFILE: home,
    APPDATA: join(home, 'AppData', 'Roaming'),
    LOCALAPPDATA: join(home, 'AppData', 'Local'),
    XDG_CONFIG_HOME: join(home, '.config'),
    AGENT_LOFT_USER_DATA_PATH: userData,
    AGENT_LOFT_BACKGROUND_LAUNCH: '1'
  }
  const run = (args) =>
    execFileAsync(cliPath, args, {
      env,
      killSignal: 'SIGKILL',
      maxBuffer: 16 * 1024 * 1024,
      timeout: 30_000
    })

  const [
    ,
    listResult,
    loftCliResult,
    loftComputerUseResult,
    computerUseResult,
    installResult,
    updateResult,
    hooksResult
  ] = await Promise.all([
    run(['--help']),
    run(['skills', 'list', '--json']),
    run(['skills', 'get', 'agent-loft-cli']),
    run(['skills', 'get', 'agent-loft-computer-use']),
    run(['skills', 'get', 'computer-use']),
    run([
      'skills',
      'install',
      '--skill',
      'agent-loft-cli',
      '--agent',
      'codex',
      '--dry-run',
      '--json'
    ]),
    run(['skills', 'update', '--skill', 'agent-loft-cli', '--dry-run', '--json']),
    // Loads main-process modules from out/main, which only exist there as vite entries.
    run(['agent', 'hooks', 'status', '--json'])
  ])
  const list = JSON.parse(listResult.stdout)
  assert(list.topics.some((topic) => topic.name === 'agent-loft-cli'))
  assert.match(loftCliResult.stdout, /name: agent-loft-cli/)
  assert.match(loftComputerUseResult.stdout, /name: agent-loft-computer-use/)
  assert.match(computerUseResult.stdout, /name: agent-loft-computer-use/)
  const install = JSON.parse(installResult.stdout)
  const update = JSON.parse(updateResult.stdout)
  assert.equal(install.executed, false)
  assert.equal(update.executed, false)
  const hooks = JSON.parse(hooksResult.stdout)
  assert.equal(hooks.ok, true)
  assert.equal(hooks.result.appliedBy, 'offline')
  assert(Array.isArray(hooks.result.statuses))
  console.log(`[packaged-cli-smoke] help, skills and agent hooks commands passed via ${cliPath}`)
} catch (error) {
  smokeFailure = error
}

// Retry Windows cleanup locks from just-exited Orca.exe/crashpad descendants; persistent lock still throws unless it would mask smoke’s original failure.
const cleanupFailure = await rm(tempRoot, {
  recursive: true,
  force: true,
  maxRetries: 20,
  retryDelay: 250
}).then(
  () => null,
  (error) => error
)

if (smokeFailure) {
  if (cleanupFailure) {
    console.warn(`[packaged-cli-smoke] temp cleanup failed: ${cleanupFailure.message}`)
  }
  throw smokeFailure
}
if (cleanupFailure) {
  throw cleanupFailure
}
