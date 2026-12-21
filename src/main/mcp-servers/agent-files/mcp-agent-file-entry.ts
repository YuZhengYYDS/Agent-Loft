// The entry Agent Loft keeps for one of its servers in Grok's, Cursor's or Droid's own MCP file: this
// app's CLI by absolute path, running `orca mcp connect`, pinned to this Agent Loft's data folder so a dev
// build and the installed app each answer for their own list.
import { createHash } from 'node:crypto'
import { basename } from 'node:path'
import type { McpFileAgent } from '../../../shared/mcp-servers/mcp-servers'
import type { ManagedTomlMarkers } from '../../agent-hooks/installation/configuration/managed-toml-ownership'
import { cmdShimArgument } from '../../bots/bot-tools-claude'
import {
  LEGACY_MCP_AGENT_FILE_HELD_INFIX,
  LEGACY_MCP_BLOCK_END,
  LEGACY_MCP_BLOCK_START,
  LEGACY_PANE_ENV_NAMES
} from '../../../shared/legacy/orca-persisted-names'
import { LOFT_AGENT_CONFIG_NAMES } from '../../../shared/loft-persisted-names'

export type McpAgentFileEntry = { command: string; args: string[]; env: Record<string, string> }

/** The Agent Loft instance the entries belong to: its data folder and its CLI launcher. */
export type McpAgentFileInstance = { userDataPath: string; launcher: string }

export function mcpAgentFileEntry(
  instance: McpAgentFileInstance,
  serverId: string,
  agent: McpFileAgent,
  platform: NodeJS.Platform
): McpAgentFileEntry {
  const args = ['mcp', 'connect', serverId, '--agent', agent]
  const env = {
    AGENT_LOFT_USER_DATA_PATH: instance.userDataPath
  }
  // A dev build's launcher is a .cmd script, which the agents can only start through cmd.
  return platform === 'win32' && /\.(cmd|bat)$/i.test(instance.launcher)
    ? { command: 'cmd', args: ['/c', instance.launcher, ...args.map(cmdShimArgument)], env }
    : { command: instance.launcher, args, env }
}

/**
 * The entry's name: the server's, then this Agent Loft's data folder by name and a short hash of its full
 * path (`linear-loft-3f2a1c`), so two Orcas on one machine never claim one name, even two profiles
 * whose folders are both called `orca`.
 */
export function mcpAgentFileEntryName(serverName: string, userDataPath: string): string {
  return `${serverName}${entrySuffix(userDataPath)}`
}

const instanceHash = (userDataPath: string): string =>
  createHash('sha256').update(userDataPath).digest('hex')

function entrySuffix(userDataPath: string): string {
  const folder = basename(userDataPath)
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .slice(0, 24)
  return `-${folder || 'orca'}-${instanceHash(userDataPath).slice(0, 6)}`
}

/** The profile an entry names; entries written by 1.7.0 carry only the old key (until 1.9.0). */
export function mcpEntryUserDataPath(
  entryEnv: Readonly<Record<string, string>> | undefined
): string | undefined {
  return (
    entryEnv?.AGENT_LOFT_USER_DATA_PATH ??
    entryEnv?.[LEGACY_PANE_ENV_NAMES.AGENT_LOFT_USER_DATA_PATH]
  )
}

/** The host server an entry this Agent Loft wrote stands for, by name; null for anyone else's entry. */
export function mcpHostServerNameOfEntry(
  entryName: string,
  entryEnv: Readonly<Record<string, string>> | undefined,
  userDataPath: string
): string | null {
  const suffix = entrySuffix(userDataPath)
  return mcpEntryUserDataPath(entryEnv) === userDataPath && entryName.endsWith(suffix)
    ? entryName.slice(0, entryName.length - suffix.length)
    : null
}

/** Where this instance holds an agent's file while it decides whether it can delete it. */
export function mcpAgentFileHeldPath(path: string, userDataPath: string): string {
  return `${path}${LOFT_AGENT_CONFIG_NAMES.mcpAgentFileHeldInfix}${instanceHash(userDataPath).slice(0, 12)}`
}

/** Where 1.7.x held it; a removal it left mid-way is put back the same way. */
export function legacyMcpAgentFileHeldPath(path: string, userDataPath: string): string {
  return `${path}${LEGACY_MCP_AGENT_FILE_HELD_INFIX}${instanceHash(userDataPath).slice(0, 12)}`
}

/** The marker lines around this instance's block in a TOML file. */
export function mcpAgentFileMarkers(userDataPath: string): ManagedTomlMarkers {
  const tag = instanceHash(userDataPath).slice(0, 12)
  return {
    startMarker: `${LOFT_AGENT_CONFIG_NAMES.mcpBlockStart} ${tag}`,
    endMarker: `${LOFT_AGENT_CONFIG_NAMES.mcpBlockEnd} ${tag}`
  }
}

/** 1.7.x's marker lines for the same block, which the next write replaces. */
export function legacyMcpAgentFileMarkers(userDataPath: string): ManagedTomlMarkers {
  const tag = instanceHash(userDataPath).slice(0, 12)
  return {
    startMarker: `${LEGACY_MCP_BLOCK_START} ${tag}`,
    endMarker: `${LEGACY_MCP_BLOCK_END} ${tag}`
  }
}
