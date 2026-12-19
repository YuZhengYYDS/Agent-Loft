import { readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { hasStructuredSessionMarker } from '../../shared/agent-launch/environment/structured-session-marker'
import {
  CALLER_IDENTITY_ENV,
  ORCA_ACP_DIRECT_MCP_AGENT_ENV,
  ORCA_AGENT_SESSION_TOOL_TOKEN_ENV,
  ORCA_SHARED_TOOL_PROCESS_PROVIDER_ENV,
  SHARED_TOOL_PROCESS_BOT_FIELD,
  SHARED_TOOL_PROCESS_CLI_ENV,
  SHARED_TOOL_PROCESS_SESSION_FILES,
  SHARED_TOOL_PROCESS_SESSION_ID_PATTERN
} from '../../shared/agent-session/lifecycle/launch/agent-session-caller-env'
import type { RuntimeClient } from './client'
import { resolveHermesActiveProfileHome } from '../../shared/hermes/hermes-active-profile-home'
import { RuntimeClientError } from './connection/types'

const SESSION_ID_RE = new RegExp(`^${SHARED_TOOL_PROCESS_SESSION_ID_PATTERN}$`)

/** This host's answer for a token: `{ env }`, the session's identity, or `{ env: null }`. */
export async function tradeSessionToolToken(
  client: Pick<RuntimeClient, 'call'>,
  token: string
): Promise<unknown> {
  return (await client.call('agentSession.toolCaller', { token }, { timeoutMs: 10_000 })).result
}

type PublishedSessionEntry = {
  record: Record<string, unknown>
}

function errnoCode(error: unknown): string | undefined {
  return typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof error.code === 'string'
    ? error.code
    : undefined
}

/** Reads published session files for providers whose plugin passes the token in env (e.g. Hermes). */
async function readPluginPublishedSessions(
  env: NodeJS.ProcessEnv
): Promise<PublishedSessionEntry[]> {
  const entries: PublishedSessionEntry[] = []
  for (const place of SHARED_TOOL_PROCESS_SESSION_FILES) {
    if (place.readsTokenFromFile) {
      continue
    }
    const given = env[place.homeEnv]?.trim() || join(homedir(), ...place.defaultHome.split('/'))
    // Hermes root homes run their active profile, where Orca published the session.
    const homes =
      place.homeEnv === 'HERMES_HOME'
        ? [...new Set([given, await resolveHermesActiveProfileHome(given)])]
        : [given]
    for (const name of place.sessionIdEnvs) {
      const sessionId = env[name]?.trim()
      if (!sessionId || !SESSION_ID_RE.test(sessionId)) {
        continue
      }
      for (const home of homes) {
        const file = await readFile(join(home, place.dir, `${sessionId}.json`), 'utf-8').catch(
          () => null
        )
        const published: unknown = file ? safeJson(file) : null
        if (isRecord(published)) {
          entries.push({ record: published })
        }
      }
    }
  }
  return entries
}

/** Reads the published session file for a shared-server provider that stores its token on disk.
 *  Always fails closed on missing id, sandbox EPERM/EACCES, absent file, or corrupt record. */
async function readRequiredSharedProviderSession(
  env: NodeJS.ProcessEnv,
  provider: string
): Promise<{ token: string; record: Record<string, unknown> } | null> {
  const place = SHARED_TOOL_PROCESS_SESSION_FILES.find(
    (entry) => entry.readsTokenFromFile && entry.provider === provider
  )
  if (!place) {
    return null
  }
  const home = env[place.homeEnv]?.trim() || join(homedir(), ...place.defaultHome.split('/'))
  const sessionId = place.sessionIdEnvs.map((name) => env[name]?.trim()).find(Boolean)
  if (!sessionId || !SESSION_ID_RE.test(sessionId)) {
    throw new RuntimeClientError(
      'session_tool_caller_missing',
      'Agent Loft could not identify which shared chat session ran this command (missing session id), so it ran nothing.'
    )
  }
  const path = join(home, place.dir, `${sessionId}.json`)
  let raw: string
  try {
    raw = await readFile(path, 'utf-8')
  } catch (error: unknown) {
    const code = errnoCode(error)
    if (code === 'EPERM' || code === 'EACCES') {
      throw new RuntimeClientError(
        'session_tool_caller_unreadable',
        `Agent Loft could not read this session's caller identity file (${code}, likely blocked by the agent sandbox), so it ran nothing. Re-run with BypassSandbox: true or outside the sandbox.`
      )
    }
    throw new RuntimeClientError(
      'session_tool_caller_missing',
      'This command ran inside a shared Agent Loft chat without a readable session identity file (the chat may have ended), so it ran nothing. Start a new chat and try again.'
    )
  }
  const published = safeJson(raw)
  if (!isRecord(published)) {
    throw new RuntimeClientError(
      'session_tool_caller_missing',
      "This command's Agent Loft session identity file was unreadable, so it ran nothing. Start a new chat and try again."
    )
  }
  const fileToken = readNonEmptyString(
    published.AGENT_LOFT_AGENT_SESSION_TOOL_TOKEN ?? published[ORCA_AGENT_SESSION_TOOL_TOKEN_ENV]
  )
  if (!fileToken) {
    throw new RuntimeClientError(
      'session_tool_caller_missing',
      published[SHARED_TOOL_PROCESS_BOT_FIELD] === '1'
        ? "This bot's tool ran without its Agent Loft identity (its chat closed, or Agent Loft's plugin stopped serving it), so it ran nothing. Start a new chat with the bot."
        : "This command's shared chat session has ended in Agent Loft, so it ran nothing. Start a new chat and try again."
    )
  }
  return { token: fileToken, record: published }
}

/** Applies this session's CLI routing env from its published file before trading the token,
 *  so stale routing inherited from a shared process never points `orca` at another runtime. */
function applyPublishedSessionCliEnv(
  env: NodeJS.ProcessEnv,
  published: Record<string, unknown> | undefined
): void {
  if (!published) {
    return
  }
  for (const key of SHARED_TOOL_PROCESS_CLI_ENV) {
    if (key.startsWith('AGENT_LOFT_')) continue
    // The packaged Windows launcher owns ORCA_CLI_COMMAND ('orca' | 'orca-ide'); don't clobber or clear it.
    if (
      key === 'ORCA_CLI_COMMAND' &&
      (env.AGENT_LOFT_WINDOWS_PACKAGED_CLI_LAUNCHER ?? env.ORCA_WINDOWS_PACKAGED_CLI_LAUNCHER) ===
        '1'
    ) {
      continue
    }
    const primary = key.replace(/^ORCA_/, 'AGENT_LOFT_')
    if (!(key in published) && !(primary in published)) {
      continue
    }
    const value = primary in published ? published[primary] : published[key]
    delete env[primary]
    if (value === null) {
      delete env[key]
    } else if (typeof value === 'string') {
      env[key] = value
      if (!/TOKEN|PAIRING/.test(key)) env[key.replace(/^ORCA_/, 'AGENT_LOFT_')] = value
    }
  }
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function readNonEmptyString(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null
  }
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}

/** Synced `orca mcp connect --agent antigravity` bridges stay inert inside `agy acp`, where Orca delivers host servers directly. */
export function isInertAntigravityMcpConnect(
  commandPath: readonly string[],
  flags: ReadonlyMap<string, string | boolean>,
  env: NodeJS.ProcessEnv
): boolean {
  const inSharedAgy =
    (
      env.AGENT_LOFT_SHARED_TOOL_PROCESS_PROVIDER ?? env[ORCA_SHARED_TOOL_PROCESS_PROVIDER_ENV]
    )?.trim() === 'antigravity'
  const inDirectAcp =
    hasStructuredSessionMarker(env) &&
    (env.AGENT_LOFT_ACP_DIRECT_MCP_AGENT ?? env[ORCA_ACP_DIRECT_MCP_AGENT_ENV])?.trim() ===
      'antigravity'
  if (
    commandPath.length !== 2 ||
    commandPath[0] !== 'mcp' ||
    commandPath[1] !== 'connect' ||
    (!inSharedAgy && !inDirectAcp)
  ) {
    return false
  }
  const id = flags.get('id')
  const agent = flags.get('agent')
  return (
    typeof id === 'string' &&
    id.trim().length > 0 &&
    typeof agent === 'string' &&
    agent.trim() === 'antigravity' &&
    !flags.has('workspace') &&
    flags.get('outside-workspace') !== true
  )
}

/** A chat whose tools run in a process other chats share carries a token in place of its identity:
 *  trade it with this host once, before anything reads the identity. Without an answer the command
 *  runs nothing: as no one it would pass as the owner, past a bot's own limits. */
export async function adoptSessionToolCaller(
  env: NodeJS.ProcessEnv,
  trade: (token: string) => Promise<unknown>
): Promise<void> {
  let token = (
    env.AGENT_LOFT_AGENT_SESSION_TOOL_TOKEN ?? env[ORCA_AGENT_SESSION_TOOL_TOKEN_ENV]
  )?.trim()
  let matched: Record<string, unknown> | undefined
  const sharedProvider = (
    env.AGENT_LOFT_SHARED_TOOL_PROCESS_PROVIDER ?? env[ORCA_SHARED_TOOL_PROCESS_PROVIDER_ENV]
  )?.trim()
  if (!token && sharedProvider) {
    const required = await readRequiredSharedProviderSession(env, sharedProvider)
    if (required) {
      token = required.token
      matched = required.record
    }
  }
  if (!token) {
    const entries = await readPluginPublishedSessions(env)
    if (entries.some((entry) => entry.record[SHARED_TOOL_PROCESS_BOT_FIELD] === '1')) {
      throw new RuntimeClientError(
        'session_tool_caller_missing',
        "This bot's tool ran without its Agent Loft identity (its chat closed, or Agent Loft's plugin stopped serving it), so it ran nothing. Start a new chat with the bot."
      )
    }
    return
  }
  if (!matched && !sharedProvider) {
    const entries = await readPluginPublishedSessions(env)
    matched = entries.find(
      (entry) =>
        (entry.record.AGENT_LOFT_AGENT_SESSION_TOOL_TOKEN ??
          entry.record[ORCA_AGENT_SESSION_TOOL_TOKEN_ENV]) === token
    )?.record
  }
  // Load the session's CLI routing env before trading the token so the local client connects to this session's Orca.
  applyPublishedSessionCliEnv(env, matched)
  // The token stays: a CLI that runs itself again (packaged re-entry) trades it again.
  // The shared process's own identity is whichever chat started it.
  for (const key of CALLER_IDENTITY_ENV) {
    delete env[key]
    delete env[key.replace(/^ORCA_/, 'AGENT_LOFT_')]
  }
  const answer = await trade(token).catch((error: unknown) => {
    throw new RuntimeClientError(
      'session_tool_caller_unavailable',
      `Agent Loft could not confirm which chat ran this command, so it ran nothing: ${error instanceof Error ? error.message : String(error)}`
    )
  })
  const caller = isRecord(answer) && isRecord(answer.env) ? answer.env : null
  if (!caller) {
    throw new RuntimeClientError(
      'session_tool_caller_ended',
      "This command's chat process has ended in Agent Loft (the chat closed or restarted, or Agent Loft did), so it ran nothing. Run it again from the chat."
    )
  }
  for (const key of CALLER_IDENTITY_ENV) {
    if (key.startsWith('AGENT_LOFT_')) continue
    const value = caller[key.replace(/^ORCA_/, 'AGENT_LOFT_')] ?? caller[key]
    if (typeof value === 'string' && value.length > 0) {
      env[key] = value
      if (!/TOKEN|PAIRING/.test(key)) env[key.replace(/^ORCA_/, 'AGENT_LOFT_')] = value
    }
  }
}
