import { getAppEnvironment, hasAppEnvironment } from '../../app-lifecycle/app-environment'
import {
  LEGACY_CLI_COMMAND,
  LEGACY_DEV_CLI_COMMAND,
  LEGACY_DOT_DIR,
  LEGACY_IDE_CLI_COMMAND
} from '../../legacy/orca-persisted-names'
import { LOFT_CLI_LAUNCHER_DIR_NAME } from '../../cli/orca-cli-command-name'
import { LOFT_DOT_DIR } from '../../loft-persisted-names'

// A Windows server's data root: the 1.8.0 name, or the 1.7.x one until its first 1.8.0 start.
const DATA_ROOT_NAMES = [LOFT_DOT_DIR, LEGACY_DOT_DIR] as const
const psDataRootNames = DATA_ROOT_NAMES.map((name) => `'${name}'`).join(',')

// Full setup for the commands in the retrieved brief.
// Compare exact paths apart from slash direction and Windows case. Do not resolve "..".
export const managedWindowsCliSetup = [
  "$ErrorActionPreference='Stop'",
  String.raw`$root=$env:AGENT_LOFT_USER_DATA_PATH.Replace('/','\')`,
  String.raw`$active=$env:AGENT_LOFT_CLI_COMMAND.Replace('/','\')`,
  String.raw`if ($root -notmatch '^[A-Za-z]:\\' -or -not (@(${psDataRootNames}) | Where-Object {$root.Equals((Join-Path $HOME $_),[StringComparison]::OrdinalIgnoreCase)})) {throw 'Unexpected server directory'}`,
  "$cliDir=Join-Path $root 'cli'",
  `$bin=Join-Path $cliDir '${LOFT_CLI_LAUNCHER_DIR_NAME}'`,
  "$loftCli=Join-Path $bin 'agent-loft.exe'",
  // remove in 1.9.0: a 1.7.x pane names the old cli\bin folder.
  "$oldBin=Join-Path $cliDir 'bin'",
  "$old=Join-Path $oldBin 'orca.exe'",
  "$oldLoft=Join-Path $oldBin 'agent-loft.exe'",
  "if (-not ($active.Equals($loftCli,[StringComparison]::OrdinalIgnoreCase) -or $active.Equals($old,[StringComparison]::OrdinalIgnoreCase) -or $active.Equals($oldLoft,[StringComparison]::OrdinalIgnoreCase))) {throw 'Unexpected launcher'}",
  '$bin=Split-Path -Parent $active',
  "$loftCli=Join-Path $bin 'agent-loft.exe'",
  "foreach ($p in $root,$cliDir,$bin) {if ((Get-Item -LiteralPath $p -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) {throw 'Unexpected link'}}",
  "if (-not [IO.Directory]::GetFileSystemEntries($bin,'agent-loft.exe').Length) {$loftCli=$active}",
  '$entry=Get-Item -LiteralPath $loftCli -Force',
  "if ($entry.PSIsContainer -or ($entry.Attributes -band [IO.FileAttributes]::ReparsePoint)) {throw 'Invalid launcher'}"
].join('; ')

// Keep argv delivery below the typed-line budget. Derive every segment from PowerShell's
// home and constants, never from a client string. 1024 is FileAttributes.ReparsePoint.
// $d is whichever data-root constant names the server's root; with none, !$n throws.
const privateBinFor = (folder: string): string =>
  String.raw`$ErrorActionPreference='Stop';$p=$HOME;$d=${psDataRootNames}|?{$p+'\'+$_ -eq $env:AGENT_LOFT_USER_DATA_PATH.Replace('/','\')};foreach($n in $d,'cli','${folder}','agent-loft.exe'){`
const runPrivate = String.raw`$p=Join-Path $p $n;if(!$n -or (Get-Item -Force -LiteralPath $p).Attributes -band 1024){throw 1}};& $p`
const primaryPrefix = `${privateBinFor(LOFT_CLI_LAUNCHER_DIR_NAME)}${runPrivate}`
// remove in 1.9.0: pointers written by 1.7.x name cli\bin, and a pane's launcher is orca.exe until it closes.
const legacyPrimaryPrefix = `${privateBinFor('bin')}${runPrivate}`
const managedPrefix = `${privateBinFor('bin')}if($n -eq 'agent-loft.exe' -and -not [IO.Directory]::GetFileSystemEntries($p,$n).Length){$n='orca.exe'};${runPrivate}`

function windowsBriefLauncher(cli: string): string {
  const host = hasAppEnvironment() ? getAppEnvironment() : null
  if (cli !== 'agent-loft' || !host?.getCliLauncherPath) {
    return cli
  }
  // Only the serving process knows the active launcher. Never interpolate a path in a prompt.
  const normalize = (value: string) => value.replaceAll('\\', '/').toLowerCase()
  const root = normalize(host.getPath('userData'))
  if (root.startsWith('/') && host.getPath('home').startsWith('/')) {
    return cli // A POSIX status preview may compact a Windows peer's brief.
  }
  const active = normalize(host.getCliLauncherPath() ?? '')
  if (
    !/^[a-z]:\//u.test(root) ||
    root.split('/').some((part) => part === '..' || part === '.') ||
    !DATA_ROOT_NAMES.some((name) => root === `${normalize(host.getPath('home'))}/${name}`) ||
    ![
      `${root}/cli/${LOFT_CLI_LAUNCHER_DIR_NAME}/agent-loft.exe`,
      `${root}/cli/bin/orca.exe`,
      `${root}/cli/bin/agent-loft.exe`
    ].includes(active)
  ) {
    throw new Error('Missing managed Windows CLI')
  }
  if (active.endsWith('/orca.exe')) {
    return managedPrefix
  }
  return active.includes('/cli/bin/') ? legacyPrimaryPrefix : primaryPrefix
}

// Bounded scan covers the single-line pointer plus an optional same-line sandbox hint and pasted_content wrappers.
const BRIEF_POINTER_SCAN_LIMIT = 1024
// A pointer already sent may name the command 1.7.x gave its terminal.
const POINTER_CLI_WORDS = [
  'agent-loft',
  LEGACY_CLI_COMMAND,
  LEGACY_DEV_CLI_COMMAND,
  LEGACY_IDE_CLI_COMMAND
].join('|')
const BRIEF_POINTER_RE = new RegExp(
  String.raw`^\s*(?:<pasted_content[^>]{0,64}>\s*)*You are a worker started by (?:Agent Loft|Orca), the multi-agent IDE you are running in\. Get your task from (?:Agent Loft|Orca) by running \`?(?:${POINTER_CLI_WORDS})\s+orchestration\s+brief\s+--dispatch\s+(ctx_[A-Za-z0-9_-]+)\`?(?:,\s+then follow it\.?)?(?:[ \t]+[^\r\n]+)?(?:\s*<\/pasted_content>)*\s*$`
)

/** Single-line Windows terminal worker pointer; backticks stay intact under PowerShell single quotes and cmd double quotes. */
export function buildWindowsDispatchBriefPointer(
  dispatchId: string,
  cli: 'agent-loft' | 'orca-dev' = 'agent-loft'
): string {
  const launcher = windowsBriefLauncher(cli)
  if (launcher !== cli) {
    return `In PowerShell run \`${launcher} orchestration brief --dispatch ${dispatchId}\`, then follow it.`
  }
  return `You are a worker started by Agent Loft, the multi-agent IDE you are running in. Get your task from Agent Loft by running \`${launcher} orchestration brief --dispatch ${dispatchId}\`, then follow it.`
}

/** Extract the Dispatch ID from a brief-pointer prompt, or null for other prompts. */
export function getLoftDispatchBriefPointerDispatchId(prompt: string): string | null {
  const input = prompt.slice(0, BRIEF_POINTER_SCAN_LIMIT)
  for (const prefix of [managedPrefix, legacyPrimaryPrefix, primaryPrefix]) {
    const marker = `In PowerShell run \`${prefix}`
    if (input.includes(marker)) {
      return (
        BRIEF_POINTER_RE.exec(
          input.replace(
            marker,
            'You are a worker started by Agent Loft, the multi-agent IDE you are running in. Get your task from Agent Loft by running `agent-loft'
          )
        )?.[1] ?? null
      )
    }
  }
  const match = BRIEF_POINTER_RE.exec(input)
  return match?.[1] ?? null
}
