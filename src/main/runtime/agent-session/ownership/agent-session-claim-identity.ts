import { createHash, createHmac, randomBytes } from 'node:crypto'
import {
  closeSync,
  mkdirSync,
  openSync,
  readFileSync,
  realpathSync,
  statSync,
  writeFileSync
} from 'node:fs'
import { dirname, isAbsolute, join, normalize } from 'node:path'
import {
  AGENT_SESSION_CLAIM_DIGEST_VERSION,
  type AgentSessionExecutionClaim
} from '../../../../shared/agent-session/lifecycle/operations/agent-session-host-authority'
import { getAgentResumeArgv } from '../../../../shared/agent-launch/startup/agent-resume-argv'
import {
  isResumableTuiAgent,
  normalizeAgentProviderSession,
  type AgentProviderSessionMetadata,
  type ResumableTuiAgent
} from '../../../../shared/agent-session/lifecycle/agent-session-resume'
import {
  LEGACY_AGENT_SESSION_CLAIM_DOMAIN,
  LEGACY_AGENT_SESSION_WORKTREE_CLAIM_DOMAIN
} from '../../../../shared/legacy/orca-persisted-names'

const CLAIM_DOMAINS = {
  current: {
    identity: 'agent-loft-agent-session-claim-v1',
    worktree: 'agent-loft-agent-session-worktree-v1'
  },
  legacy: {
    identity: LEGACY_AGENT_SESSION_CLAIM_DOMAIN,
    worktree: LEGACY_AGENT_SESSION_WORKTREE_CLAIM_DOMAIN
  }
} as const

/** `legacy` for a 1.7.x daemon that outlived the upgrade: its owners hold 1.7.x digests. */
export type AgentSessionClaimNaming = keyof typeof CLAIM_DOMAINS

const COORDINATION_KEY_BYTES = 32
const COORDINATION_KEY_FILE = 'agent-session-authority.key'
const TRANSCRIPT_PATH_MAX_BYTES = 16 * 1024

export type ProviderExecutionNamespace = {
  machine: string
  principal: string
  container: string
  providerRoot: string
}

export type CanonicalAgentSessionIdentity = {
  agent: ResumableTuiAgent
  providerSession: AgentProviderSessionMetadata
}

function encodeFields(fields: readonly string[]): Buffer {
  const chunks: Buffer[] = []
  for (const field of fields) {
    const value = Buffer.from(field, 'utf8')
    const length = Buffer.allocUnsafe(4)
    length.writeUInt32BE(value.length)
    chunks.push(length, value)
  }
  return Buffer.concat(chunks)
}

function canonicalPathForPlatform(value: string): string {
  const canonical = normalize(realpathSync(value))
  return process.platform === 'win32' ? canonical.toLocaleLowerCase('en-US') : canonical
}

export function canonicalizeAgentSessionIdentity(
  agent: unknown,
  rawProviderSession: unknown
): CanonicalAgentSessionIdentity {
  if (!isResumableTuiAgent(agent)) {
    throw new Error('agent_session_identity_required')
  }
  const providerSession = normalizeAgentProviderSession(rawProviderSession)
  if (!providerSession || !getAgentResumeArgv(agent, providerSession)) {
    throw new Error('agent_session_identity_required')
  }
  if (agent !== 'pi' && agent !== 'prime-agent') {
    return { agent, providerSession }
  }
  const transcriptPath = providerSession.transcriptPath
  if (
    !transcriptPath ||
    !isAbsolute(transcriptPath) ||
    Buffer.byteLength(transcriptPath, 'utf8') > TRANSCRIPT_PATH_MAX_BYTES
  ) {
    throw new Error('agent_session_identity_required')
  }
  const canonicalTranscriptPath = canonicalPathForPlatform(transcriptPath)
  if (!statSync(canonicalTranscriptPath).isFile()) {
    throw new Error('agent_session_identity_required')
  }
  return {
    agent,
    providerSession: { ...providerSession, transcriptPath: canonicalTranscriptPath }
  }
}

export class AgentSessionClaimSigner {
  readonly keyId: string

  constructor(
    private readonly authorityDomainId: string,
    private readonly key: Buffer
  ) {
    if (key.length !== COORDINATION_KEY_BYTES) {
      throw new Error('agent_session_ownership_unknown')
    }
    this.keyId = createHash('sha256').update(key).digest('base64url').slice(0, 22)
  }

  createClaim(args: {
    namespace: ProviderExecutionNamespace
    identity: CanonicalAgentSessionIdentity
    canonicalWorktreeId: string
    naming?: AgentSessionClaimNaming
  }): AgentSessionExecutionClaim {
    const naming = args.naming ?? 'current'
    const claim = {
      digestVersion: AGENT_SESSION_CLAIM_DIGEST_VERSION,
      keyId: this.keyId,
      identityDigest: this.identityDigest(args, naming),
      worktreeScopeDigest: this.hmac([
        CLAIM_DOMAINS[naming].worktree,
        this.authorityDomainId,
        ...namespaceFields(args.namespace),
        args.canonicalWorktreeId
      ]),
      agent: args.identity.agent
    }
    // Lets a record a 1.7.x daemon wrote under the old digest still match this claim.
    return naming === 'legacy'
      ? claim
      : { ...claim, legacyIdentityDigest: this.identityDigest(args, 'legacy') }
  }

  private identityDigest(
    args: { namespace: ProviderExecutionNamespace; identity: CanonicalAgentSessionIdentity },
    naming: AgentSessionClaimNaming
  ): string {
    const { identity } = args
    return this.hmac([
      CLAIM_DOMAINS[naming].identity,
      this.authorityDomainId,
      ...namespaceFields(args.namespace),
      identity.agent,
      identity.providerSession.key,
      identity.providerSession.id,
      identity.agent === 'pi' || identity.agent === 'prime-agent'
        ? (identity.providerSession.transcriptPath ?? '')
        : ''
    ])
  }

  private hmac(fields: readonly string[]): string {
    return createHmac('sha256', this.key).update(encodeFields(fields)).digest('base64url')
  }
}

function namespaceFields(namespace: ProviderExecutionNamespace): string[] {
  return [namespace.machine, namespace.principal, namespace.container, namespace.providerRoot]
}

export function loadAgentSessionClaimSigner(
  profileDirectory: string,
  authorityDomainId: string
): AgentSessionClaimSigner {
  const keyPath = join(profileDirectory, COORDINATION_KEY_FILE)
  mkdirSync(dirname(keyPath), { recursive: true })
  let key: Buffer
  try {
    key = readFileSync(keyPath)
  } catch {
    const candidate = randomBytes(COORDINATION_KEY_BYTES)
    let fd: number | null = null
    try {
      fd = openSync(keyPath, 'wx', 0o600)
      writeFileSync(fd, candidate)
      key = candidate
    } catch {
      key = readFileSync(keyPath)
    } finally {
      if (fd !== null) {
        closeSync(fd)
      }
    }
  }
  // Replacing a corrupt key would make surviving ownership incomparable; refuse authority instead.
  if (key.length !== COORDINATION_KEY_BYTES) {
    throw new Error('agent_session_ownership_unknown')
  }
  return new AgentSessionClaimSigner(authorityDomainId, key)
}

export function createEphemeralAgentSessionClaimSigner(
  authorityDomainId: string
): AgentSessionClaimSigner {
  return new AgentSessionClaimSigner(authorityDomainId, randomBytes(COORDINATION_KEY_BYTES))
}
