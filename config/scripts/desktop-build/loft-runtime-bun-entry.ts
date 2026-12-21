import process from 'node:process'
import {
  isLoftInternalChildFlag,
  isLoftInternalChildName
} from '../../../src/shared/runtime/loftd-internal-child'

async function runCli(args: readonly string[]): Promise<void> {
  process.argv = [process.argv[0] ?? process.execPath, process.execPath, ...args]
  const cliCwd =
    typeof process.env.AGENT_LOFT_CLI_CWD === 'string' && process.env.AGENT_LOFT_CLI_CWD.length > 0
      ? process.env.AGENT_LOFT_CLI_CWD
      : process.cwd()
  if (args[0] === 'mcp' && args[1] === 'stdio-bridge') {
    const { main } = await import('../../../src/cli/index')
    await main([...args], cliCwd)
    return
  }
  await import('../../../src/cli/runtime/app-launch/packaged-cli-interpreter')
  const { runCliExecutable } = await import('../../../src/cli/cli-main')
  await runCliExecutable([...args], cliCwd)
}

async function bootDesktopBunAotRuntime(): Promise<void> {
  if (isLoftInternalChildFlag(process.argv[2])) {
    const childName = process.argv[3] ?? ''
    const remainingArgs = process.argv.slice(4)
    if (!isLoftInternalChildName(childName)) {
      process.stderr.write(`Unknown internal Agent Loft child target: ${childName}\n`)
      process.exit(1)
    }
    if (childName === 'cli') {
      await runCli(remainingArgs)
      return
    }
    const { dispatchLoftdInternalMainChild } =
      await import('../loftd-distribution/server-bundle/loftd-internal-child-dispatch')
    await dispatchLoftdInternalMainChild(childName, remainingArgs)
    return
  }

  // Default mode: act directly as the `orca` CLI binary.
  await runCli(process.argv.slice(2))
}

void bootDesktopBunAotRuntime().catch((error: unknown) => {
  console.error('[orca-runtime] Fatal startup error:', error)
  process.exit(1)
})
