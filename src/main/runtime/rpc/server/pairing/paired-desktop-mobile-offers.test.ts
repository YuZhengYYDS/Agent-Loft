// Security boundary: only a top-level runtime pairing (a desktop, or a browser paired with its own
// link) may mint mobile pairing offers or list/revoke phones it added; phones, relayed phones,
// session-only and relayed browsers and teammates are refused.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { RemoteRuntimeSharedControlConnection } from '../../../../../shared/remote-runtime/control/remote-runtime-shared-control-connection'
import {
  PAIRED_DESKTOP_LIST_MOBILE_METHOD,
  PAIRED_DESKTOP_MOBILE_OFFER_RUNTIME_CAPABILITY,
  PAIRED_DESKTOP_REVOKE_MOBILE_METHOD
} from '../../../../../shared/remote-runtime/pairing/paired-desktop-mobile-offer-contract'
import { parsePairingCode } from '../../../../../shared/remote-runtime/pairing/pairing'
import { pairedRuntimeConnectionFromOffer } from '../../../../../shared/remote-runtime/pairing/paired-runtime-connection'
import { LoftRuntimeService } from '../../../loft-runtime'
import type { RpcRequest } from '../../core'
import type { RpcDispatchStreamingOptions } from '../../dispatch/dispatcher-stream-options'
import { LoftRuntimeRpcServer } from '../runtime-rpc'
import type { DeviceEntry } from './device-entry'

class TestRpcServer extends LoftRuntimeRpcServer {
  inspectPairedDesktopGate(device: DeviceEntry) {
    return this.pairedDesktopMobileOffers(device)
  }

  dispatchWithScope(request: RpcRequest, options: RpcDispatchStreamingOptions) {
    return this.dispatcher.dispatch(request, options)
  }
}

describe('paired desktop mobile offers security boundary', () => {
  it('allows only top-level runtime pairings and isolates own-added mobile devices', async () => {
    const userDataPath = mkdtempSync(join(tmpdir(), 'loft-paired-desktop-mobile-offer-'))
    const server = new TestRpcServer({
      runtime: new LoftRuntimeService(),
      userDataPath,
      enableWebSocket: true,
      wsPort: 0
    })
    await server.start()

    const connections: RemoteRuntimeSharedControlConnection[] = []
    const connect = (offerUrl: string) => {
      const parsed = parsePairingCode(offerUrl)!
      const conn = new RemoteRuntimeSharedControlConnection(
        pairedRuntimeConnectionFromOffer(parsed)
      )
      connections.push(conn)
      return conn
    }

    try {
      const registry = server.getDeviceRegistry()!
      const desktopAOffer = server.createPairingOffer({
        address: '127.0.0.1',
        scope: 'runtime',
        name: 'Desktop A'
      })
      if (!desktopAOffer.available) {
        throw new Error('Expected Desktop A pairing offer')
      }
      registry.updateLastSeen(desktopAOffer.deviceId)
      const desktopBOffer = server.createPairingOffer({
        address: '127.0.0.1',
        scope: 'runtime',
        name: 'Desktop B'
      })
      const phoneOffer = server.createPairingOffer({
        address: '127.0.0.1',
        scope: 'mobile',
        name: 'Direct Phone'
      })
      if (!desktopBOffer.available || !phoneOffer.available) {
        throw new Error('Expected test pairing offers')
      }

      const desktopAConn = connect(desktopAOffer.pairingUrl)
      const phoneConn = connect(phoneOffer.pairingUrl)

      const status = await desktopAConn.request<{ capabilities?: string[] }>(
        'status.get',
        undefined,
        5000
      )
      expect(status).toMatchObject({ ok: true })
      if (status.ok) {
        expect(status.result.capabilities).toContain(PAIRED_DESKTOP_MOBILE_OFFER_RUNTIME_CAPABILITY)
      }

      const ownedPhoneOffer = server.createPairingOffer({
        address: '127.0.0.1',
        scope: 'mobile',
        name: 'Desktop A phone',
        createdByDeviceId: desktopAOffer.deviceId
      })
      const otherPhoneOffer = server.createPairingOffer({
        address: '127.0.0.1',
        scope: 'mobile',
        name: 'Desktop B phone',
        createdByDeviceId: desktopBOffer.deviceId
      })
      if (!ownedPhoneOffer.available || !otherPhoneOffer.available) {
        throw new Error('Expected chained phone offers')
      }

      // Mark the phone paired and fork a device-key row (modern phone flow) to verify list/revoke.
      registry.updateLastSeen(ownedPhoneOffer.deviceId)
      const forked = registry.forkDeviceKey(ownedPhoneOffer.deviceId, 'B'.repeat(43), 'iPhone 16')
      const otherDeviceId = otherPhoneOffer.deviceId
      registry.updateLastSeen(otherDeviceId)

      const listA = await desktopAConn.request(PAIRED_DESKTOP_LIST_MOBILE_METHOD, null, 5000)
      expect(listA).toMatchObject({
        ok: true,
        result: { devices: [{ deviceId: forked.deviceId, name: 'iPhone 16' }] }
      })

      // Desktop A cannot revoke Desktop B's phone or Desktop B itself.
      expect(
        await desktopAConn.request(
          PAIRED_DESKTOP_REVOKE_MOBILE_METHOD,
          { deviceId: otherDeviceId },
          5000
        )
      ).toMatchObject({ ok: true, result: { status: 'not_found' } })
      expect(
        await desktopAConn.request(
          PAIRED_DESKTOP_REVOKE_MOBILE_METHOD,
          { deviceId: desktopBOffer.deviceId },
          5000
        )
      ).toMatchObject({ ok: true, result: { status: 'not_found' } })

      // Desktop A can revoke its own forked phone, cleaning up the superseded anchor too.
      expect(
        await desktopAConn.request(
          PAIRED_DESKTOP_REVOKE_MOBILE_METHOD,
          { deviceId: forked.deviceId },
          5000
        )
      ).toMatchObject({ ok: true, result: { status: 'revoked' } })
      expect(registry.getDevice(forked.deviceId)).toBeNull()
      expect(registry.getDevice(ownedPhoneOffer.deviceId)).toBeNull()

      // Phone caller is refused on both methods.
      for (const [method, params] of [
        [PAIRED_DESKTOP_LIST_MOBILE_METHOD, null],
        [PAIRED_DESKTOP_REVOKE_MOBILE_METHOD, { deviceId: otherDeviceId }]
      ] as const) {
        expect(await phoneConn.request(method, params, 5000)).toMatchObject({
          ok: false,
          error: { code: 'forbidden' }
        })
      }

      // Delegated phone, browser child, ephemeral browser, and bot-share teammate are refused.
      const desktopAEntry = registry.getDevice(desktopAOffer.deviceId)!
      const [delegatedPhone, browserChild] = registry.upsertDelegatedMobileDevices(desktopAEntry, [
        { phoneKey: 'p1', name: 'Relayed Phone' },
        { phoneKey: 'b1', name: 'Browser Child', scope: 'runtime', browser: true }
      ])
      const ephemeralFork = registry.forkDeviceKey(
        desktopAOffer.deviceId,
        'C'.repeat(43),
        'Browser Tab',
        { ephemeral: true }
      )
      expect(server.inspectPairedDesktopGate(delegatedPhone!)).toBeUndefined()
      expect(server.inspectPairedDesktopGate(browserChild!)).toBeUndefined()
      expect(server.inspectPairedDesktopGate(ephemeralFork)).toBeUndefined()

      // Teammate (bot-share) is refused in both chats-only and workspace tiers.
      for (const workspaceTier of [undefined, true as const]) {
        const res = await server.dispatchWithScope(
          {
            id: 'teammate-req',
            authToken: '',
            method: PAIRED_DESKTOP_LIST_MOBILE_METHOD,
            params: null
          },
          {
            callerScope: {
              kind: 'bot-share',
              botId: 'bot-1',
              accountId: 'acct-1',
              ...(workspaceTier ? { workspaceTier } : {})
            }
          }
        )
        expect(res).toMatchObject({ ok: false, error: { code: 'forbidden' } })
      }

      // Revoking Desktop B cascades to the phone Desktop B created.
      expect(server.revokeRuntimeAccess(desktopBOffer.deviceId)).toBe(true)
      expect(registry.getDevice(otherDeviceId)).toBeNull()
    } finally {
      for (const conn of connections) {
        conn.close()
      }
      await server.stop()
      rmSync(userDataPath, { recursive: true, force: true })
    }
  })
})
