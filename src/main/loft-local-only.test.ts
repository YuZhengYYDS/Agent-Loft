import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { isPostHogSdkLoaded, loadPostHogSdk } from './telemetry/posthog-transport'
import { isCloudRpc } from '../shared/loft-local-only'
import { renderServeReadiness, type ServeReadiness } from './server/serve-readiness'
import { WAKING_PLACE_REFUSAL } from './bots/bot-owner-writes'
import {
  parsePluginInstallLink,
  pluginInstallLinkFromArguments
} from '../shared/plugins/catalog/plugin-install-link'
import { buildProjectOidcClaims } from '../shared/project/cloud/project-cloud-oidc-contract'
import {
  resolveMobilePairingConnectionMode,
  canMintMobilePairingOffer
} from '../shared/remote-runtime/pairing/mobile-pairing-connection-mode'
import { resolveRelayEndpoint } from '../shared/remote-runtime/relay/client/relay-director-resolve'
import {
  botShareIdFromArguments,
  parseBotShareId,
  parseSkillShareId,
  skillShareIdFromArguments
} from '../shared/skills/sharing/skill-share-link'
import { resolveArtifactCloudApiUrl } from './artifacts/artifact-cloud-config'
import { resolveConnectorOrigin } from './connector-cloud/connector-origin'
import { checkLoftStarred, starLoft } from './github/client/fetch/loft-star'
import type { IpcHandleListener } from './ipc/lazy-ipc-handle-group'
import { registerLazyPluginMarketplaceHandlers } from './ipc/plugins/lazy-plugin-marketplaces-ipc'
import {
  createOwnerPairingOffer,
  requestMobilePairingOffer,
  type PairingOfferServer
} from './runtime/rpc/server/pairing/pairing-offer-requests'
import { createPairedDesktopMobileOffer } from './runtime/rpc/server/pairing/delegated-phone-server-offers'
import { fetchReleaseFeedTags } from './updater/releases/updater-release-feed-fetch'
import { mainSessionFetch } from './network/main-session-fetch'
import {
  getLoftCloudAuthConfig,
  isLoftCloudDevAuthEnabled,
  type LoftCloudAuthConfig
} from './loft-profiles/cloud-auth/profile-cloud-auth-config'
import { getLoftProfileAuthStatusFromProfile } from './loft-profiles/cloud-auth/profile-cloud-auth-status'
import {
  refreshLoftCloudSession,
  revokeLoftCloudSession
} from './loft-profiles/cloud-auth/profile-cloud-client'
import {
  clearLoftCloudSession,
  getLoftCloudSessionPath,
  readLoftCloudSession,
  readStoredTeamPolicySession,
  saveLoftCloudSession,
  type LoftCloudSession
} from './loft-profiles/cloud-session/profile-cloud-session-store'
import type { ActiveLoftProfileState } from './loft-profiles/profile-index-store'
import { fetchPluginInstallStats } from './plugins/catalog/plugin-install-stats-service'
import { resolvePushGatewayOrigin } from './runtime/push/push-gateway-origin'
import { uploadSkillPackageToSignedPolicy } from './skills/cloud/skill-cloud-direct-upload'
import { isRoutedLoftDeepLink } from './startup/open-routing/loft-deep-link-url'

vi.mock('electron', () => ({ ipcMain: {} }))
vi.mock('./network/main-session-fetch', () => ({ mainSessionFetch: vi.fn() }))
const network = vi.fn().mockRejectedValue(new Error('Unexpected fetch'))
const origin = 'https://cloud.invalid'
const env = {
  AGENT_LOFT_CLOUD_API_URL: origin,
  LOFT_CLOUD_DEV_AUTH: '1',
  AGENT_LOFT_CLOUD_CLIENT_ID: 'test',
  LOFT_PUSH_GATEWAY_URL: origin,
  LOFT_CONNECTOR_ORIGIN: origin
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('fetch', network)
})
afterEach(() => {
  vi.unstubAllGlobals()
  expect(mainSessionFetch).not.toHaveBeenCalled()
  expect(network).not.toHaveBeenCalled()
})

it('does not use cloud configuration on managed, packaged or developer hosts', () => {
  for (const packaged of [true, false]) {
    for (const managed of [true, false]) {
      expect(getLoftCloudAuthConfig(env, packaged, managed).configured).toBe(false)
    }
    expect(isLoftCloudDevAuthEnabled(env, packaged)).toBe(false)
    expect(() => resolveConnectorOrigin(env, packaged)).toThrow(/unavailable/)
    expect(() => resolvePushGatewayOrigin(env, packaged)).toThrow(/unavailable/)
    expect(() => resolveArtifactCloudApiUrl(origin, env, packaged)).toThrow(/unavailable/)
  }
  expect(() =>
    buildProjectOidcClaims({
      orgId: 'org',
      projectId: 'project',
      principalKind: 'bot',
      principalId: 'bot',
      issuer: origin
    })
  ).toThrow(/unavailable/)
})

it('ignores a linked profile and never refreshes, revokes or overwrites saved credentials', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'loft-profile-test-'))
  try {
    const active = {
      profile: { id: 'fake', cloud: { userId: 'linked' } }
    } as unknown as ActiveLoftProfileState
    const config = { refreshEndpoint: origin, logoutEndpoint: origin } as LoftCloudAuthConfig
    const session = {
      accessToken: 'fake',
      refreshToken: 'fake',
      expiresAt: Date.now() + 60000,
      capabilities: {}
    } as LoftCloudSession
    const path = getLoftCloudSessionPath('fake', directory)
    mkdirSync(dirname(path), { recursive: true })
    const content = JSON.stringify({ version: 1, format: 'plaintext', session })
    writeFileSync(path, content)
    expect(getLoftProfileAuthStatusFromProfile(active, directory)).toMatchObject({
      configured: false,
      state: 'unconfigured'
    })
    expect(readLoftCloudSession('fake', directory).status).toBe('missing')
    expect(await readStoredTeamPolicySession('fake', directory)).toBeUndefined()
    expect(() => saveLoftCloudSession('fake', directory, session)).toThrow(/unavailable/)
    await expect(refreshLoftCloudSession(config, session)).rejects.toThrow(/unavailable/)
    await expect(revokeLoftCloudSession(config, session)).rejects.toThrow(/unavailable/)
    clearLoftCloudSession('fake', directory)
    expect(readFileSync(path, 'utf8')).toBe(content)
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
})

it('allows direct pairing and refuses relay recovery even with a saved resume token', async () => {
  const connectionMode = resolveMobilePairingConnectionMode('automatic', { signedIn: true })
  expect(connectionMode).toBe('local-only')
  expect(canMintMobilePairingOffer({ connectionMode, signedIn: false })).toBe(true)
  expect(canMintMobilePairingOffer({ connectionMode: 'automatic', signedIn: true })).toBe(false)
  await expect(
    resolveRelayEndpoint({
      relay: {
        v: 1,
        directorUrl: origin,
        cellUrl: origin,
        assignmentEpoch: 1,
        relayHostId: 'abcdefghijklmnop',
        e2eeFraming: 2
      },
      resumeToken: 'fake',
      fetchImpl: network
    })
  ).rejects.toThrow(/unavailable/)
})

it('rejects direct signed uploads and plugin statistics requests before network access', async () => {
  await expect(
    uploadSkillPackageToSignedPolicy({
      policy: { url: origin, fields: {} },
      archivePath: 'fake',
      expectedBytes: 1,
      fetcher: network
    })
  ).rejects.toThrow(/unavailable/)
  await expect(fetchPluginInstallStats(network, origin)).rejects.toThrow(/unavailable/)
})

it('ignores old open-url and second-instance links', () => {
  for (const value of [
    'orca://plugins/install?plugin=sample',
    'orca://skills/share/abcdefghijklmnop',
    'https://share.orca.dev/skills/share/abcdefghijklmnop',
    'https://app.orca.dev/bots/share/abcdefghijklmnop',
    'orca://bots/share/abcdefghijklmnop',
    'abcdefghijklmnop'
  ]) {
    expect(isRoutedLoftDeepLink(value)).toBe(false)
    expect(parsePluginInstallLink(value)).toBeNull()
    expect(pluginInstallLinkFromArguments(['app', value])).toBeNull()
    expect(parseBotShareId(value)).toBeNull()
    expect(parseSkillShareId(value)).toBeNull()
    expect(skillShareIdFromArguments(['app', value])).toBeNull()
    expect(botShareIdFromArguments(['app', value])).toBeNull()
  }
})

it('rejects cloud RPCs and keeps local routes available', () => {
  for (const key of [
    'loftAccount.signOut',
    'loftAccount.signIn.start',
    'connector.act',
    'connector.react',
    'bots.connectors',
    'pairing.provisionRelay',
    'notifications.registerPush',
    'artifacts.share',
    'bots.share.publish',
    'skills.share',
    'plugins.catalogList',
    'plugins.update'
  ]) {
    expect(isCloudRpc(key), key).toBe(true)
  }
  for (const key of [
    'git.push',
    'connector.reply',
    'connector.wakeReplyPlace',
    'bots.list',
    'skills.discover',
    'plugins.list',
    'projects.list'
  ]) {
    expect(isCloudRpc(key), key).toBe(false)
  }
})

it('rejects legacy mobile requests before touching the listener or device registry', async () => {
  const server = {} as PairingOfferServer
  expect((await createOwnerPairingOffer(server, { scope: 'mobile', relay: true })).available).toBe(
    false
  )
  expect((await requestMobilePairingOffer(server, { connectionMode: 'automatic' })).available).toBe(
    false
  )
  const offered = await createPairedDesktopMobileOffer({} as never, {} as never, {
    connectionMode: 'automatic'
  })
  expect(offered.available).toBe(false)
  const mint = vi.fn().mockResolvedValue({ available: true, endpoint: 'ws://192.0.2.1' })
  const direct = await requestMobilePairingOffer(
    { ...server, createMobilePairingOffer: mint },
    { connectionMode: 'local-only', address: '192.0.2.1' }
  )
  expect(direct.available).toBe(true)
  expect(mint).toHaveBeenCalledWith(
    expect.objectContaining({ connectionMode: 'local-only', address: '192.0.2.1' })
  )
})

it('never loads marketplace services for restored renderer IPCs', () => {
  const handlers = new Map<string, IpcHandleListener>()
  const load = vi.fn()
  registerLazyPluginMarketplaceHandlers({} as never, load, vi.fn(), vi.fn(), {
    handle: (name, listener) => handlers.set(name, listener)
  })
  const invoke = (name: string) => handlers.get(`plugins:${name}`)?.({} as never)
  expect(invoke('listMarketplaces')).toEqual([])
  expect(invoke('listMarketplacePlugins')).toEqual([])
  expect(invoke('getInstallCounts')).toEqual({})
  for (const operation of ['installMarketplacePlugin', 'refreshMarketplaces', 'addMarketplace']) {
    expect(() => invoke(operation)).toThrow(/unavailable/)
  }
  expect(load).not.toHaveBeenCalled()
})

it('does not check the old release feed or perform a repository star action', async () => {
  expect(await fetchReleaseFeedTags()).toBeNull()
  expect(await checkLoftStarred()).toBeNull()
  expect(await starLoft()).toBe(false)
})

it('refuses to load the outbound telemetry SDK', async () => {
  await expect(loadPostHogSdk()).rejects.toThrow(/unavailable/)
  expect(isPostHogSdkLoaded()).toBe(false)
})

it('names the app in server readiness while keeping the JSON event type', () => {
  const readiness: ServeReadiness = {
    runtimeId: 'runtime',
    boundEndpoint: null,
    advertisedEndpoint: null,
    managedWslCliReconciliation: 'settled',
    pairing: { available: false, reason: 'disabled_by_operator', guidance: 'No pairing' }
  }
  expect(renderServeReadiness(readiness, { mode: 'human' })).toMatch(/^Agent Loft server ready\n/)
  expect(JSON.parse(renderServeReadiness(readiness, { mode: 'json' })).type).toBe(
    'orca_server_ready'
  )
})

it('does not redirect a Linear owner write to an unavailable reply destination', () => {
  expect(WAKING_PLACE_REFUSAL).toContain('agent-loft linear')
  expect(WAKING_PLACE_REFUSAL).not.toMatch(/bot reply|orca /)
})
