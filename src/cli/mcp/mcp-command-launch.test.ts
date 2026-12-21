import { describe, expect, it } from 'vitest'
import { prepareMcpCommandLaunch } from './mcp-command-launch'

describe('prepareMcpCommandLaunch AGENT_LOFT_USER_DATA_PATH boundary', () => {
  it('preserves AGENT_LOFT_USER_DATA_PATH only for opted-in structured-session launches', () => {
    const server = { command: process.execPath, args: ['server.js'], env: {} }
    const sealedBase = {
      AGENT_LOFT_STRUCTURED_SESSION: '1',
      AGENT_LOFT_AGENT_SESSION_ID: 'chat-1',
      AGENT_LOFT_USER_DATA_PATH: '/custom/orca-profile',
      ELECTRON_RUN_AS_NODE: '1',
      AGENT_LOFT_MCP_STDIO_TARGET: '{"command":"node"}'
    }

    const bridged = prepareMcpCommandLaunch(server, process.cwd(), {
      platform: 'linux',
      baseEnv: sealedBase,
      preserveUserDataPath: true
    })
    expect(bridged.env.AGENT_LOFT_USER_DATA_PATH).toBe('/custom/orca-profile')
    expect(bridged.env.AGENT_LOFT_AGENT_SESSION_ID).toBe('chat-1')
    expect(bridged.env.ELECTRON_RUN_AS_NODE).toBeUndefined()
    expect(bridged.env.AGENT_LOFT_MCP_STDIO_TARGET).toBeUndefined()

    // Default callers (orca mcp connect / exec) and non-structured shells still strip it.
    expect(
      prepareMcpCommandLaunch(server, process.cwd(), { platform: 'linux', baseEnv: sealedBase }).env
        .AGENT_LOFT_USER_DATA_PATH
    ).toBeUndefined()
    expect(
      prepareMcpCommandLaunch(server, process.cwd(), {
        platform: 'linux',
        baseEnv: {
          AGENT_LOFT_USER_DATA_PATH: '/custom/orca-profile',
          AGENT_LOFT_STRUCTURED_SESSION: ''
        },
        preserveUserDataPath: true
      }).env.AGENT_LOFT_USER_DATA_PATH
    ).toBeUndefined()
  })

  it('matches structured marker and AGENT_LOFT_USER_DATA_PATH case-insensitively on Windows', () => {
    const server = { command: 'C:\\node\\node.exe', args: ['server.js'], env: {} }
    const winBase = {
      agent_loft_structured_session: '1',
      agent_loft_user_data_path: 'C:\\Users\\alice\\AppData\\Roaming\\orca-dev',
      agent_loft_mcp_stdio_target_0: 'chunk'
    }

    const kept = prepareMcpCommandLaunch(server, 'C:\\work', {
      platform: 'win32',
      baseEnv: winBase,
      preserveUserDataPath: true
    })
    expect(kept.env.agent_loft_user_data_path).toBe('C:\\Users\\alice\\AppData\\Roaming\\orca-dev')
    expect(kept.env.agent_loft_mcp_stdio_target_0).toBeUndefined()

    const overridden = prepareMcpCommandLaunch(
      { ...server, env: { AGENT_LOFT_USER_DATA_PATH: 'C:\\explicit\\profile' } },
      'C:\\work',
      { platform: 'win32', baseEnv: winBase, preserveUserDataPath: true }
    )
    expect(overridden.env.AGENT_LOFT_USER_DATA_PATH).toBe('C:\\explicit\\profile')
    expect(overridden.env.agent_loft_user_data_path).toBeUndefined()
  })
})
