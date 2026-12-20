import process from 'node:process'
import {
  isLoftInternalChildName,
  LOFT_INTERNAL_CHILD_FLAG
} from '../../../../src/shared/runtime/loftd-internal-child'

async function bootLoftdBunBinary(): Promise<void> {
  if (process.argv[2] === LOFT_INTERNAL_CHILD_FLAG) {
    const childName = process.argv[3] ?? ''
    const remainingArgs = process.argv.slice(4)
    if (!isLoftInternalChildName(childName)) {
      process.stderr.write(`Unknown internal Orca child target: ${childName}\n`)
      process.exit(1)
    }
    if (childName === 'cli') {
      process.argv = [process.argv[0] ?? process.execPath, process.execPath, ...remainingArgs]
      const cliCwd =
        typeof process.env.ORCA_CLI_CWD === 'string' && process.env.ORCA_CLI_CWD.length > 0
          ? process.env.ORCA_CLI_CWD
          : process.cwd()
      if (remainingArgs[0] === 'mcp' && remainingArgs[1] === 'stdio-bridge') {
        const { main } = await import('../../../../src/cli/index')
        await main(remainingArgs, cliCwd)
      } else {
        await import('../../../../src/cli/runtime/app-launch/packaged-cli-interpreter')
        const { runCliExecutable } = await import('../../../../src/cli/cli-main')
        await runCliExecutable(remainingArgs, cliCwd)
      }
      return
    }
    const { dispatchLoftdInternalMainChild } = await import('./loftd-internal-child-dispatch')
    await dispatchLoftdInternalMainChild(childName, remainingArgs)
    return
  }

  await import('../../../../src/main/loftd/main')
}

void bootLoftdBunBinary().catch((error: unknown) => {
  console.error('[orcad-bun] Fatal startup error:', error)
  process.exit(1)
})
