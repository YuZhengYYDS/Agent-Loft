import { EventEmitter } from 'node:events'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  loftdSupervisorMessage,
  type LoftdCandidateBound
} from '../../../shared/remote-runtime/serve-supervisor/loftd-supervised-update-handoff'

const TXN = '5f0c1f0e-7a52-4d0e-9a0b-2f6a3c1d9e11'

function supervisedHost(variables: Record<string, string>, connected = true) {
  const sent: unknown[] = []
  const env: NodeJS.ProcessEnv = { ...variables }
  const host = Object.assign(new EventEmitter(), {
    env,
    connected,
    send: (message: unknown) => sent.push(message) > 0
  })
  return { host, sent }
}

async function loadChannel() {
  vi.resetModules()
  return import('./loftd-supervisor-channel')
}

const bound: LoftdCandidateBound = {
  pid: 1,
  runtimeId: 'candidate-runtime',
  boundEndpoint: 'ws://127.0.0.1:1',
  health: {
    buildHash: 'feedfacefeedface',
    buildVersion: '0.1.0+bbbbbbbbbbbb',
    nodeVersion: '24.0.0',
    nodeAbi: '137',
    platform: 'linux',
    arch: 'x64',
    pid: 1,
    terminalDaemon: {
      state: 'live',
      ownsFreshSessions: true,
      pid: 2,
      buildVersion: null,
      entryPath: null,
      protocolVersion: null,
      cgroupUnit: null,
      selfTest: { ok: true, coverage: 'pty-spawn', verdict: 'healthy', durationMs: 1 }
    }
  }
}
const { health, ...endpoint } = bound
type Channel = Awaited<ReturnType<typeof loadChannel>>
/** Commits as startup does, counting how often the launcher hash and daemon probe would run. */
function commit(channel: Channel) {
  const collect = vi.fn(async () => health)
  return { collect, readiness: channel.commitLoftdCandidateWithHealth(collect, () => endpoint) }
}
/** A turn of the event loop settles every already-resolvable promise without waiting on the clock. */
async function settled(promise: Promise<unknown>): Promise<string> {
  let state = 'pending'
  promise.then(
    () => (state = 'resolved'),
    () => (state = 'rejected')
  )
  await new Promise((resolve) => setImmediate(resolve))
  return state
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('supervised server channel', () => {
  it('is absent, and gates nothing, on an ordinary launch', async () => {
    const channel = await loadChannel()
    const { host, sent } = supervisedHost({})
    const taken = channel.takeLoftdSupervisorChannel(host)
    expect(taken.owned).toBe(false)
    expect(channel.loftdCandidateUncommitted()).toBe(false)
    await taken.armed()
    const { collect, readiness } = commit(channel)
    const collectForReadiness = await readiness
    expect(collect).not.toHaveBeenCalled()
    await collectForReadiness()
    expect(collect).toHaveBeenCalledTimes(1)
    expect(sent).toEqual([])
    expect(host.listenerCount('message') + host.listenerCount('disconnect')).toBe(0)
  })

  it('holds a candidate before the profile and before serving until its own cutover says so', async () => {
    const channel = await loadChannel()
    const { host, sent } = supervisedHost({
      AGENT_LOFT_SERVE_SUPERVISOR_IPC: '1',
      AGENT_LOFT_SERVE_CANDIDATE_TXN: TXN
    })
    const taken = channel.takeLoftdSupervisorChannel(host)
    // Cleared so nothing this server launches inherits the supervisor.
    expect(host.env).toEqual({})
    const armed = taken.armed()
    host.emit('message', loftdSupervisorMessage('another-cutover', { kind: 'arm' }))
    expect(await settled(armed)).toBe('pending')
    host.emit('message', loftdSupervisorMessage(TXN, { kind: 'arm' }))
    expect(await settled(armed)).toBe('resolved')

    const second = await loadChannel()
    const next = supervisedHost({
      AGENT_LOFT_SERVE_SUPERVISOR_IPC: '1',
      AGENT_LOFT_SERVE_CANDIDATE_TXN: TXN
    })
    second.takeLoftdSupervisorChannel(next.host)
    const { collect, readiness: committed } = commit(second)
    expect(await settled(committed)).toBe('pending')
    expect(second.loftdCandidateUncommitted()).toBe(true)
    expect(next.sent).toEqual([loftdSupervisorMessage(TXN, { kind: 'bound', bound })])
    next.host.emit('message', loftdSupervisorMessage('another-cutover', { kind: 'commit' }))
    expect(await settled(committed)).toBe('pending')
    next.host.emit('message', loftdSupervisorMessage(TXN, { kind: 'commit' }))
    expect(await settled(committed)).toBe('resolved')
    expect(second.loftdCandidateUncommitted()).toBe(false)
    // Readiness reuses the verdict the supervisor judged instead of probing the daemon again.
    expect(await (await committed)()).toBe(health)
    expect(collect).toHaveBeenCalledTimes(1)
    expect(sent).toEqual([])
  })

  it('ends an undecided candidate when the supervisor is lost or a stop arrives', async () => {
    for (const lose of ['disconnect', 'stop', 'gone-before-start'] as const) {
      const channel = await loadChannel()
      const { host } = supervisedHost(
        { AGENT_LOFT_SERVE_SUPERVISOR_IPC: '1', AGENT_LOFT_SERVE_CANDIDATE_TXN: TXN },
        lose !== 'gone-before-start'
      )
      const taken = channel.takeLoftdSupervisorChannel(host)
      if (lose === 'gone-before-start') {
        await expect(taken.armed()).rejects.toBeInstanceOf(channel.LoftdSupervisorLostError)
        continue
      }
      const { readiness: committed } = commit(channel)
      if (lose === 'disconnect') {
        host.emit('disconnect')
      } else {
        channel.abortLoftdCandidateCommit('stop requested')
      }
      await expect(committed).rejects.toBeInstanceOf(channel.LoftdSupervisorLostError)
      expect(channel.loftdCandidateUncommitted()).toBe(true)
    }
  })

  it('stops a supervised server when its supervisor disconnects', async () => {
    const channel = await loadChannel()
    const { host } = supervisedHost({ AGENT_LOFT_SERVE_SUPERVISOR_IPC: '1' })
    expect(channel.takeLoftdSupervisorChannel(host).owned).toBe(true)
    const { installLoftdShutdownSignals } = await import('./loftd-lifecycle')
    const signals = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const
    const signalListeners = signals.map((signal) => process.listeners(signal))
    const disconnectListeners = process.listeners('disconnect')
    const realSend = process.send
    const realConnected = process.connected
    process.send = () => true
    process.connected = true
    const exited = Promise.withResolvers<number>()
    const stop = vi.fn(async () => {})
    try {
      installLoftdShutdownSignals(stop, 1_000, { exit: (code) => exited.resolve(code) })
      expect(stop).not.toHaveBeenCalled()
      const addedDisconnectListeners = process
        .listeners('disconnect')
        .filter((listener) => !disconnectListeners.includes(listener))
      expect(addedDisconnectListeners).toHaveLength(1)
      addedDisconnectListeners[0]()
      expect(await exited.promise).toBe(0)
      expect(stop).toHaveBeenCalledTimes(1)
    } finally {
      process.send = realSend
      process.connected = realConnected
      signals.forEach((signal, index) => {
        for (const listener of process.listeners(signal)) {
          if (!signalListeners[index].includes(listener)) {
            process.off(signal, listener)
          }
        }
      })
      for (const listener of process.listeners('disconnect')) {
        if (!disconnectListeners.includes(listener)) {
          process.off('disconnect', listener)
        }
      }
    }
  })
})
