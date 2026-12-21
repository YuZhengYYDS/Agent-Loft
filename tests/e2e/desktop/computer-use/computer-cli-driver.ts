import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { access, mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { createElectronHomeIsolation } from '../electron-fixtures/electron-home-isolation'

const execFileAsync = promisify(execFile)
const RUNTIME_METADATA_FILE = 'orca-runtime.json'
let loftDevUserDataPath: string | null = null
let loftServeProcess: ChildProcess | null = null
let loftServeStdout = ''
let loftServeStderr = ''

export type CliResult = {
  stdout: string
  stderr: string
}

type RunLoftCliOptions = {
  retryMissingRuntimeMetadata?: boolean
}

export async function runLoftCli(
  args: string[],
  options: RunLoftCliOptions = {}
): Promise<CliResult> {
  try {
    return await runLoftCliOnce(args)
  } catch (error) {
    if (
      options.retryMissingRuntimeMetadata !== false &&
      isMissingRuntimeMetadataError(args, error)
    ) {
      // Windows can lose the dev runtime while launching the fixture app; reopen once before the desktop action.
      await ensureLoftRuntimeLaunched()
      return await runLoftCliOnce(args)
    }
    throw error
  }
}

async function runLoftCliOnce(args: string[]): Promise<CliResult> {
  const devCli = join(process.cwd(), 'config/scripts/development/launch/loft-dev.mjs')
  const command = process.env.AGENT_LOFT_COMPUTER_CLI ?? process.execPath
  const cliArgs = process.env.AGENT_LOFT_COMPUTER_CLI ? args : [devCli, ...args]
  const env = process.env.AGENT_LOFT_COMPUTER_CLI
    ? { ...process.env }
    : await createComputerE2ERuntimeEnv()
  try {
    const result = await execFileAsync(command, cliArgs, {
      env,
      maxBuffer: 20 * 1024 * 1024
    })
    return { stdout: result.stdout, stderr: result.stderr }
  } catch (error) {
    if (error && typeof error === 'object' && 'stdout' in error && 'stderr' in error) {
      const output = error as { message: string; stdout: string; stderr: string }
      throw new Error(`${output.message}\nstdout:\n${output.stdout}\nstderr:\n${output.stderr}`)
    }
    throw error
  }
}

export async function ensureLoftRuntimeLaunched(): Promise<void> {
  if (!process.env.AGENT_LOFT_COMPUTER_CLI && process.platform === 'win32') {
    await ensureLoftRuntimeServed()
    return
  }
  await runLoftCli(['open', '--json'], { retryMissingRuntimeMetadata: false })
  await waitForLoftRuntimeReady()
}

export async function stopLoftRuntime(): Promise<void> {
  const processToStop = loftServeProcess
  if (!processToStop?.pid) {
    return
  }
  loftServeProcess = null
  if (process.platform === 'win32') {
    try {
      await execFileAsync('taskkill.exe', ['/PID', String(processToStop.pid), '/T', '/F'])
    } catch {
      // The foreground test runtime may already have exited.
    }
    return
  }
  processToStop.kill()
}

export function parseJsonOutput<T>(stdout: string): T {
  return JSON.parse(stdout) as T
}

async function getComputerE2eLoftDevUserDataPath(): Promise<string> {
  if (!loftDevUserDataPath) {
    // Use a fresh profile so a retained dev runtime cannot execute stale provider code.
    loftDevUserDataPath = await mkdtemp(join(tmpdir(), 'loft-computer-runtime-'))
  }
  return loftDevUserDataPath
}

async function waitForLoftRuntimeReady(): Promise<void> {
  const userDataPath = await getComputerE2eLoftDevUserDataPath()
  const metadataPath = join(userDataPath, RUNTIME_METADATA_FILE)
  const deadline = Date.now() + 15000
  let lastError: unknown = null

  while (Date.now() < deadline) {
    try {
      await access(metadataPath)
      const status = parseJsonOutput<{
        result: { runtime: { reachable: boolean } }
      }>((await runLoftCli(['status', '--json'], { retryMissingRuntimeMetadata: false })).stdout)
      if (status.result.runtime.reachable) {
        return
      }
    } catch (error) {
      lastError = error
    }
    await delay(250)
  }

  const detail = [
    lastError instanceof Error ? `Last error: ${lastError.message}` : null,
    loftServeStdout.trim() ? `serve stdout: ${loftServeStdout.trim()}` : null,
    loftServeStderr.trim() ? `serve stderr: ${loftServeStderr.trim()}` : null
  ]
    .filter(Boolean)
    .join(' ')
  throw new Error(`Agent Loft runtime metadata was not ready at ${metadataPath}.${detail}`)
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function ensureLoftRuntimeServed(): Promise<void> {
  if (!loftServeProcess || loftServeProcess.exitCode !== null) {
    const devCli = join(process.cwd(), 'config/scripts/development/launch/loft-dev.mjs')
    const env = await createComputerE2ERuntimeEnv()
    loftServeStdout = ''
    loftServeStderr = ''
    loftServeProcess = spawn(process.execPath, [devCli, 'serve', '--no-pairing', '--json'], {
      env,
      windowsHide: true
    })
    loftServeProcess.stdout?.on('data', (chunk) => {
      loftServeStdout += String(chunk)
    })
    loftServeProcess.stderr?.on('data', (chunk) => {
      loftServeStderr += String(chunk)
    })
    loftServeProcess.once('exit', () => {
      loftServeProcess = null
    })
    process.once('exit', () => {
      loftServeProcess?.kill()
    })
  }
  await waitForLoftRuntimeReady()
}

async function createComputerE2ERuntimeEnv(): Promise<NodeJS.ProcessEnv> {
  const userDataDir =
    process.env.AGENT_LOFT_DEV_USER_DATA_PATH ?? (await getComputerE2eLoftDevUserDataPath())
  // Strip ELECTRON_RUN_AS_NODE or the Electron child runs as plain Node.
  const { ELECTRON_RUN_AS_NODE: _electronRunAsNode, ...inheritedEnv } = process.env
  void _electronRunAsNode
  const isolation = createElectronHomeIsolation({
    inheritedEnv,
    launchEnv: {},
    extraEnv: {},
    userDataDir
  })
  return {
    ...isolation.env,
    // Keep CLI and Electron on the same runtime metadata while fixture HOME/Codex isolation remains in force.
    AGENT_LOFT_DEV_USER_DATA_PATH: userDataDir
  }
}

function isMissingRuntimeMetadataError(args: string[], error: unknown): boolean {
  if (args[0] !== 'computer') {
    return false
  }
  if (!error || typeof error !== 'object' || !('message' in error)) {
    return false
  }
  const message = String((error as { message?: unknown }).message)
  return (
    message.includes('"code": "runtime_unavailable"') &&
    message.includes('Could not read Agent Loft runtime metadata')
  )
}
