// @vitest-environment happy-dom
// A paired server's sign-in pages open only in one of its bots' workspaces, so with none Settings
// says to create one there instead of offering buttons that can only fail.

import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TooltipProvider } from '@/components/ui/tooltip'
import { ConfirmationDialogProvider } from '@/components/dismiss/confirmation/confirmation-dialog'
import { publishBots, setBotHostListing, stampBotHost } from '@/lib/bot-catalog-snapshot'
import { useAppStore } from '@/store'
import type { Bot } from '../../../../../shared/bot-types'
import type { ExecutionHostId } from '../../../../../shared/execution-host/execution-host'
import { refreshBotHost } from '@/lib/bot-catalog'
import { BotComputerGroup } from './BotSettingsGroups'

const SERVER: ExecutionHostId = 'runtime:g16'
const LOCAL: ExecutionHostId = 'local'
const SERVER_BOTS: Bot[] = []
// Holds the server's list read until a test lets it answer.
let serverListed: Promise<void> = Promise.resolve()

// The paired server and this computer, as their runtimes answer.
const answers: Record<string, (target: unknown) => unknown> = {
  'bots.list': async (target) => {
    if (isServer(target)) {
      await serverListed
    }
    return {
      bots: isServer(target) ? SERVER_BOTS : [botOn(LOCAL, 'local-bot')],
      threadReplies: true
    }
  },
  'google.status': () => ({
    client: { projectId: 'acme-google', clientId: 'id.apps.googleusercontent.com' },
    accounts: [],
    bots: [],
    defaultAccount: null
  })
}

function isServer(target: unknown): boolean {
  return (
    typeof target === 'object' &&
    target !== null &&
    'kind' in target &&
    target.kind === 'environment'
  )
}

vi.mock('@/runtime/rpc/compatibility/runtime-capability-proof', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  runtimeEnvironmentSupportsCapability: () => true
}))

vi.mock('@/runtime/rpc/calls/runtime-rpc-call', () => ({
  callRuntimeRpc: vi.fn(async (target: unknown, method: string) => {
    const answer = answers[method]
    // Reads this test doesn't answer stay pending, as a slow host's would.
    return answer ? answer(target) : new Promise(() => {})
  })
}))

function botOn(hostId: ExecutionHostId, id: string, links: Partial<Bot> = {}): Bot {
  // The host stamps each listed bot with itself.
  return stampBotHost(hostId, {
    id,
    name: id,
    hostId: 'local',
    folder: id,
    folderWorkspaceId: `fw-${id}`,
    agent: 'claude',
    avatar: null,
    paused: false,
    notifications: { needsPermission: true, taskComplete: true, couldNotFinish: true },
    members: [],
    slack: null,
    linear: null,
    github: null,
    chatSessionId: null,
    createdAt: 1,
    updatedAt: 1,
    ...links
  })
}

let container: HTMLDivElement
let root: ReturnType<typeof createRoot>

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  setBotHostListing({
    hosts: [
      { hostId: LOCAL, state: 'live' },
      { hostId: SERVER, state: 'live' }
    ],
    updateNeeded: []
  })
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  SERVER_BOTS.length = 0
  serverListed = Promise.resolve()
  // The server's kept list is emptied, then it comes back unread, as in a fresh session.
  publishBots([], { threadReplies: true, webhooks: undefined }, SERVER)
  setBotHostListing({ hosts: [], updateNeeded: [] })
  useAppStore.setState(useAppStore.getInitialState(), true)
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const settle = (): Promise<void> =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0))
  })

async function showServer({ listed = true } = {}): Promise<void> {
  if (listed) {
    publishBots(SERVER_BOTS, { threadReplies: true, webhooks: undefined }, SERVER)
  }
  publishBots([botOn(LOCAL, 'local-bot')], { threadReplies: true, webhooks: undefined }, LOCAL)
  await act(async () => {
    root.render(
      <ConfirmationDialogProvider>
        <TooltipProvider>
          <BotComputerGroup
            computer={{ hostId: SERVER, name: 'g16', local: false, state: 'live' }}
          />
        </TooltipProvider>
      </ConfirmationDialogProvider>
    )
  })
  // Each connector's state lands a tick after its read.
  await settle()
}

const LINE = 'Create a bot on g16 to connect this.'
const buttonLabels = (): string[] =>
  [...container.querySelectorAll('button')].map((button) => button.textContent?.trim() ?? '')

describe('Settings › Bots for a paired server', () => {
  it('says nothing about a missing bot until the server’s list has answered', async () => {
    let answer = (): void => {}
    serverListed = new Promise((resolve) => {
      answer = resolve
    })
    await showServer({ listed: false })
    // The server's list read, as the catalog sends it when the server comes up.
    const read = refreshBotHost(SERVER)
    expect(container.textContent).not.toContain(LINE)
    expect(buttonLabels()).not.toContain('Connect Google')

    await act(async () => {
      answer()
      await read
    })
    expect(container.textContent).toContain(LINE)
  })
})
