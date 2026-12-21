import { describe, expect, it } from 'vitest'
import { getLoftDispatchBriefPointerDispatchId } from './dispatch-brief-pointer'

const ID = 'ctx_7a1e3c9b4d2f'
const prose = (cli: string) =>
  `You are a worker started by Agent Loft, the multi-agent IDE you are running in. Get your task from Agent Loft by running \`${cli} orchestration brief --dispatch ${ID}\`, then follow it.`

describe('dispatch brief pointer', () => {
  it('finds the dispatch in pointers a 1.7.x tab saved, whatever launcher they name', () => {
    for (const cli of ['agent-loft', 'orca', 'orca-ide', 'orca-dev']) {
      expect(getLoftDispatchBriefPointerDispatchId(prose(cli))).toBe(ID)
    }
  })

  it('finds the dispatch in the PowerShell pointers of every launcher prefix', () => {
    const run = (tail: string, folder = 'bin') =>
      `In PowerShell run \`$ErrorActionPreference='Stop';$p=$HOME;$d='.agent-loft','.orca'|?{$p+'\\'+$_ -eq $env:AGENT_LOFT_USER_DATA_PATH.Replace('/','\\')};foreach($n in $d,'cli','${folder}','agent-loft.exe'){${tail}$p=Join-Path $p $n;if(!$n -or (Get-Item -Force -LiteralPath $p).Attributes -band 1024){throw 1}};& $p orchestration brief --dispatch ${ID}\`, then follow it.`
    expect(getLoftDispatchBriefPointerDispatchId(run(''))).toBe(ID)
    expect(getLoftDispatchBriefPointerDispatchId(run('', 'launcher'))).toBe(ID)
    expect(
      getLoftDispatchBriefPointerDispatchId(
        run(
          "if($n -eq 'agent-loft.exe' -and -not [IO.Directory]::GetFileSystemEntries($p,$n).Length){$n='orca.exe'};"
        )
      )
    ).toBe(ID)
  })
})
