import { describe, expect, it } from 'vitest'
import { legacyMcpAgentFileMarkers, mcpAgentFileMarkers } from './mcp-agent-file-entry'
import {
  hasOwnTomlBlock,
  withLoftEntries,
  withoutLoftEntries,
  type McpAgentFileEdit
} from './mcp-agent-file-text'

const USER_DATA = '/tmp/loft-user-data'
const edit: McpAgentFileEdit = {
  agent: 'grok',
  format: 'toml',
  markers: mcpAgentFileMarkers(USER_DATA),
  legacyMarkers: legacyMcpAgentFileMarkers(USER_DATA)
}
const entry = { command: '/bin/bridge', args: ['--serve'], env: { A: '1' } }

describe("Grok's MCP block written by 1.7.x", () => {
  it('is replaced by the new block and user tables keep their bytes; a rerun changes nothing', () => {
    const legacy = edit.legacyMarkers!
    const user = '# my config\n[mcp_servers.mine]\ncommand = "mine"\n'
    const text = `${user}\n${legacy.startMarker}\n[mcp_servers.old]\ncommand = "x"\n${legacy.endMarker}\n`
    expect(hasOwnTomlBlock(edit, text)).toBe(true)

    const stripped = withoutLoftEntries(edit, text, {}, new Map(), false)
    expect(stripped.trimEnd()).toBe(user.trimEnd())
    const written = withLoftEntries(edit, stripped, new Map([['loft', entry]]))!
    expect(written.startsWith(user)).toBe(true)
    expect(written).not.toContain(legacy.startMarker)
    expect(written).toContain(edit.markers.startMarker)

    const again = withLoftEntries(
      edit,
      withoutLoftEntries(edit, written, {}, new Map(), false),
      new Map([['loft', entry]])
    )
    expect(again).toBe(written)
  })
})
