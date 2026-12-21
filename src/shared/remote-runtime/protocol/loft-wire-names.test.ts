import { describe, expect, it } from 'vitest'
import {
  LEGACY_WIRE_CAPABILITIES,
  LEGACY_WIRE_INTERNAL_CHILD_FLAG,
  LEGACY_WIRE_LOFTD_CODE_PREFIX,
  LEGACY_WIRE_RPC_METHODS,
  LEGACY_WIRE_PROPERTY_KEYS,
  LEGACY_WIRE_SERVER_READY_TYPE
} from '../../legacy/orca-persisted-names'
import { isCloudRpc } from '../../loft-local-only'
import {
  hostUsesLoftWireNames,
  observeRemoteRuntimeHostStatusCapabilities
} from '../remote-runtime-client-framing'
import {
  isLoftInternalChildFlag,
  LOFT_INTERNAL_CHILD_FLAG
} from '../../runtime/loftd-internal-child'
import {
  advertisesCapability,
  currentWireName,
  currentWireResponse,
  isServerReadyType,
  LOFT_SERVER_READY_TYPE,
  hasLegacyWireParams,
  rpcMethodForPeer,
  rpcParamsForPeer
} from './loft-wire-names'
import {
  LOFT_WIRE_NAMES_RUNTIME_CAPABILITY,
  LOFTD_RUNTIME_CAPABILITIES
} from './loftd-runtime-capabilities'

const PEER_180 = [LOFT_WIRE_NAMES_RUNTIME_CAPABILITY]
const PEER_17X = ['runtime.status.v1']

describe('wire names between 1.7.x and 1.8.0 peers', () => {
  it('sends each renamed method by the name its peer knows, and reads both', () => {
    expect(Object.keys(LEGACY_WIRE_RPC_METHODS)).toHaveLength(23)
    for (const [current, legacy] of Object.entries(LEGACY_WIRE_RPC_METHODS)) {
      expect(current).not.toBe(legacy)
      expect(rpcMethodForPeer(current, PEER_180)).toBe(current)
      expect(rpcMethodForPeer(current, PEER_17X)).toBe(legacy)
      expect(rpcMethodForPeer(current, null)).toBe(legacy)
      expect(currentWireName(legacy)).toBe(current)
      expect(currentWireName(current)).toBe(current)
    }
    expect(rpcMethodForPeer('terminal.create', PEER_17X)).toBe('terminal.create')
  })

  it('advertises the marker and reads a capability under either name', () => {
    expect(LOFTD_RUNTIME_CAPABILITIES).toContain(LOFT_WIRE_NAMES_RUNTIME_CAPABILITY)
    for (const [current, legacy] of Object.entries(LEGACY_WIRE_CAPABILITIES)) {
      expect(advertisesCapability([legacy], current)).toBe(true)
      expect(advertisesCapability([current], current)).toBe(true)
      expect(advertisesCapability(['other.v1'], current)).toBe(false)
      expect(currentWireName(legacy)).toBe(current)
    }
  })

  it('reads a 1.7.x error code in its 1.8.0 spelling, code and message', () => {
    const legacy = `${LEGACY_WIRE_LOFTD_CODE_PREFIX}migration_stage_failed`
    const reply = currentWireResponse({
      ok: false as const,
      error: { code: legacy, message: `${legacy}:${LEGACY_WIRE_LOFTD_CODE_PREFIX}blob_missing` }
    })
    expect(reply.error).toEqual({
      code: 'loftd_migration_stage_failed',
      message: 'loftd_migration_stage_failed:loftd_blob_missing'
    })
    const current = { ok: false as const, error: { code: 'loftd_x', message: 'no_loftd_y' } }
    expect(currentWireResponse(current)).toBe(current)
  })

  it('reads the blocker codes in a renamed method’s result, and leaves other results alone', () => {
    const owned = `${LEGACY_WIRE_LOFTD_CODE_PREFIX}migration_target_owned`
    const legacyMethod = LEGACY_WIRE_RPC_METHODS['loftd.migration.catalogState']
    const result = { blocking: [{ code: owned, detail: owned }], state: 'staged' }
    for (const method of ['loftd.migration.catalogState', legacyMethod]) {
      expect(currentWireResponse({ ok: true, result }, method)).toEqual({
        ok: true,
        result: {
          blocking: [{ code: 'loftd_migration_target_owned', detail: owned }],
          state: 'staged'
        }
      })
    }
    const unrenamed = { ok: true, result: { code: owned } }
    expect(currentWireResponse(unrenamed, 'terminal.create')).toBe(unrenamed)
  })

  it('reads the keys 1.8.0 renamed in any result a 1.7.x host sends, and passes a 1.8.0 one through', () => {
    const legacy = LEGACY_WIRE_PROPERTY_KEYS
    const session = {
      [legacy.loftSessionId]: 's1',
      [legacy.loftStop]: { cause: 'crash' },
      text: 'x'
    }
    const sent = { ok: true, result: { sessions: [session], [legacy.loftVersion]: '1.7.1' } }
    expect(currentWireResponse(sent, 'agentSession.list')).toEqual({
      ok: true,
      result: {
        sessions: [{ loftSessionId: 's1', loftStop: { cause: 'crash' }, text: 'x' }],
        loftVersion: '1.7.1'
      }
    })
    const current = { ok: true, result: { sessions: [{ loftSessionId: 's1', text: 'x' }] } }
    expect(currentWireResponse(current, 'agentSession.list')).toBe(current)
  })

  it('keeps every cloud RPC refused under its 1.7.x name', () => {
    for (const [current, legacy] of Object.entries(LEGACY_WIRE_RPC_METHODS)) {
      expect(isCloudRpc(legacy), legacy).toBe(isCloudRpc(current))
    }
    expect(isCloudRpc('loftAccount.signOut')).toBe(true)
  })

  it('accepts the readiness type and internal-child flag either version sends', () => {
    expect(isServerReadyType(LOFT_SERVER_READY_TYPE)).toBe(true)
    expect(isServerReadyType(LEGACY_WIRE_SERVER_READY_TYPE)).toBe(true)
    expect(isServerReadyType('other')).toBe(false)
    expect(isLoftInternalChildFlag(LOFT_INTERNAL_CHILD_FLAG)).toBe(true)
    expect(isLoftInternalChildFlag(LEGACY_WIRE_INTERNAL_CHILD_FLAG)).toBe(true)
    expect(isLoftInternalChildFlag('--other')).toBe(false)
  })

  it('skips the old-name walk only while the host’s last status advertised 1.8.0 names', () => {
    const host = 'host-key'
    const legacy = `${LEGACY_WIRE_LOFTD_CODE_PREFIX}x`
    const reply = { ok: false as const, error: { code: legacy, message: legacy } }
    const read = () => currentWireResponse(reply, undefined, hostUsesLoftWireNames(host)).error
    expect(read().code).toBe('loftd_x')
    observeRemoteRuntimeHostStatusCapabilities(host, { runtimeId: 'r', capabilities: PEER_180 })
    expect(read()).toBe(reply.error)
    observeRemoteRuntimeHostStatusCapabilities(host, { runtimeId: 'r', capabilities: PEER_17X })
    expect(read().code).toBe('loftd_x')
  })
})

describe('request params for a 1.7.x peer', () => {
  const generate = {
    worktreeId: 'w',
    sourceControlAiResolvedParams: { agentId: 'a', model: 'm', usesLoftDefaultModel: true },
    agentCmdOverrides: { loftHome: 'user data' }
  }

  it('carry the old key at the known path of a known method, and nothing else', () => {
    expect(rpcParamsForPeer(generate, [], 'git.generateCommitMessage')).toEqual({
      ...generate,
      sourceControlAiResolvedParams: { agentId: 'a', model: 'm', usesOrcaDefaultModel: true }
    })
    expect(
      rpcParamsForPeer(
        { codexHome: '/c', loftCodexHome: '/h' },
        [],
        'agentHooks.prepareCodexForWslPane'
      )
    ).toEqual({ codexHome: '/c', orcaCodexHome: '/h' })
  })

  it('leave user data and other methods untouched', () => {
    const mcp = { server: 's', arguments: { loftSessionId: 'x', loftHome: 'y' } }
    expect(rpcParamsForPeer(mcp, [], 'mcp.callTool')).toBe(mcp)
    expect(rpcParamsForPeer(generate, [], 'terminal.send')).toBe(generate)
  })

  it('keep the 1.8.0 keys for a 1.8.0 peer and for a peer whose status is unknown', () => {
    expect(
      rpcParamsForPeer(generate, [LOFT_WIRE_NAMES_RUNTIME_CAPABILITY], 'git.generateCommitMessage')
    ).toBe(generate)
    expect(rpcParamsForPeer(generate, null, 'git.generateCommitMessage')).toBe(generate)
  })

  it('wait for the host status only when something needs renaming', () => {
    expect(hasLegacyWireParams(generate, 'git.generateCommitMessage')).toBe(true)
    expect(hasLegacyWireParams(generate, 'terminal.send')).toBe(false)
  })
})
