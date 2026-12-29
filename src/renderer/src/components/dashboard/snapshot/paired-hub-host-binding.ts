import {
  canonicalExecutionHostId,
  getRepoExecutionHostId,
  getRepoSshConnectionId,
  getWorktreeExecutionHostId,
  LOCAL_EXECUTION_HOST_ID,
  parseExecutionHostId,
  toRuntimeExecutionHostId,
  toSshExecutionHostId,
  type ExecutionHostId
} from '../../../../../shared/execution-host/execution-host'
import type { Repo } from '../../../../../shared/repository/repo-types'
import type { Worktree } from '../../../../../shared/worktree/types'
import {
  collectActiveDashboardWorkspaces,
  type ActiveDashboardWorkspace,
  type DashboardWorkspaceState
} from './dashboard-snapshot-workspaces'

export type ResolvedHostList = readonly ExecutionHostId[] | 'conflict'

type ConnectionHostEvidence =
  | { kind: 'none' }
  | { kind: 'exact'; hostId: ExecutionHostId }
  | { kind: 'bare'; ssh: ExecutionHostId; runtime: ExecutionHostId }

/** Verified paired-HUB worktree binding linking an SSH target and its paired runtime host. */
export type PairedHubHostBinding = {
  sshHostId: `ssh:${string}`
  runtimeHostId: `runtime:${string}`
}

export type HostEvidenceMatchInput = {
  targetHost: ExecutionHostId
  ptyHosts: ResolvedHostList
  tabHosts: ResolvedHostList
  fallbackTabHost?: ExecutionHostId
  connectionId: string | null | undefined
  pairedHubBinding?: PairedHubHostBinding | null
  candidateHosts?: ReadonlySet<ExecutionHostId>
  onNoEvidence: () => boolean
}

export function canonicalHost(hostId: string): ExecutionHostId {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: callers pass ExecutionHostId or wire host strings preserved when unparseable.
  return (canonicalExecutionHostId(hostId) ?? hostId) as ExecutionHostId
}

/** Extract a verified paired-HUB SSH + runtime binding from a single worktree/repo ownership record. */
export function resolveWorkspacePairedHubBinding(
  worktree: Pick<Worktree, 'hostId' | 'runtimeOwnerEnvironmentId'>,
  repo?: Pick<Repo, 'executionHostId' | 'connectionId'> | null
): PairedHubHostBinding | null {
  const worktreeHost = parseExecutionHostId(worktree.hostId)
  const runtimeOwnerEnv = worktree.runtimeOwnerEnvironmentId?.trim() || null
  const runtimeOwnerHost = runtimeOwnerEnv ? toRuntimeExecutionHostId(runtimeOwnerEnv) : null
  const repoHost = repo ? parseExecutionHostId(getRepoExecutionHostId(repo)) : null
  const repoRuntimeHost =
    repoHost?.kind === 'runtime' ? toRuntimeExecutionHostId(repoHost.environmentId) : null
  const repoSshConn = repo ? getRepoSshConnectionId(repo) : null
  const repoSshHost = repoSshConn ? toSshExecutionHostId(repoSshConn) : null

  if (worktreeHost?.kind === 'ssh' && runtimeOwnerHost) {
    const sshHostId = toSshExecutionHostId(worktreeHost.targetId)
    if (repo) {
      if (repoRuntimeHost !== runtimeOwnerHost) {
        return null
      }
      if (repoSshHost && repoSshHost !== sshHostId) {
        return null
      }
    }
    return { sshHostId, runtimeHostId: runtimeOwnerHost }
  }

  if (repoRuntimeHost && repoSshHost) {
    if (runtimeOwnerHost && runtimeOwnerHost !== repoRuntimeHost) {
      return null
    }
    if (worktreeHost?.kind === 'local') {
      return null
    }
    if (
      worktreeHost?.kind === 'ssh' &&
      toSshExecutionHostId(worktreeHost.targetId) !== repoSshHost
    ) {
      return null
    }
    if (
      worktreeHost?.kind === 'runtime' &&
      toRuntimeExecutionHostId(worktreeHost.environmentId) !== repoRuntimeHost
    ) {
      return null
    }
    return { sshHostId: repoSshHost, runtimeHostId: repoRuntimeHost }
  }

  return null
}

function bindingCoversHost(binding: PairedHubHostBinding, hostId: ExecutionHostId): boolean {
  return hostId === binding.sshHostId || hostId === binding.runtimeHostId
}

function activePairedHubBinding(
  binding: PairedHubHostBinding | null | undefined,
  targetHost: ExecutionHostId
): PairedHubHostBinding | null {
  return binding && bindingCoversHost(binding, targetHost) ? binding : null
}

export function workspaceExecutionHostId(workspace: ActiveDashboardWorkspace): ExecutionHostId {
  const explicit = getWorktreeExecutionHostId(workspace.worktree, workspace.repo ?? undefined)
  if (explicit !== LOCAL_EXECUTION_HOST_ID) {
    return canonicalExecutionHostId(explicit) ?? explicit
  }
  const runtimeOwner = workspace.worktree.runtimeOwnerEnvironmentId?.trim()
  if (
    !workspace.worktree.hostId &&
    !workspace.repo?.executionHostId &&
    !workspace.repo?.connectionId &&
    runtimeOwner
  ) {
    return toRuntimeExecutionHostId(runtimeOwner)
  }
  return explicit
}

export type WorktreeBindingIndex = {
  counts: Map<string, number>
  hostsByWorktree: Map<string, Set<ExecutionHostId>>
  uniqueBindingsByWorkspace: WeakMap<ActiveDashboardWorkspace, PairedHubHostBinding | null>
  uniqueBindingsByWorktree: Map<string, PairedHubHostBinding[]>
}

function bindingCandidateKey(
  primaryHost: ExecutionHostId,
  binding: PairedHubHostBinding | null
): string {
  return binding
    ? `paired\0${primaryHost}\0${binding.runtimeHostId}\0${binding.sshHostId}`
    : `host\0${primaryHost}`
}

export function buildWorktreeBindingIndex(
  workspaces: readonly ActiveDashboardWorkspace[]
): WorktreeBindingIndex {
  const counts = new Map<string, number>()
  const hostsByWorktree = new Map<string, Set<ExecutionHostId>>()
  const claimCountsByWorktree = new Map<string, Map<ExecutionHostId, number>>()
  const seenCandidatesByWorktree = new Map<string, Set<string>>()
  const rawBindings = new WeakMap<ActiveDashboardWorkspace, PairedHubHostBinding | null>()

  for (const workspace of workspaces) {
    const id = workspace.worktree.id
    const primaryHost = workspaceExecutionHostId(workspace)
    const binding = resolveWorkspacePairedHubBinding(workspace.worktree, workspace.repo)
    rawBindings.set(workspace, binding)

    // Deduplicate identical (worktreeId, primaryHost, transportHostId, executionHostId) candidates.
    const candidateKey = bindingCandidateKey(primaryHost, binding)
    const seenCandidates = seenCandidatesByWorktree.get(id) ?? new Set<string>()
    if (seenCandidates.has(candidateKey)) {
      continue
    }
    seenCandidates.add(candidateKey)
    seenCandidatesByWorktree.set(id, seenCandidates)

    counts.set(id, (counts.get(id) ?? 0) + 1)
    const claimed = binding ? [binding.sshHostId, binding.runtimeHostId] : [primaryHost]
    const hostSet = hostsByWorktree.get(id) ?? new Set<ExecutionHostId>()
    const claims = claimCountsByWorktree.get(id) ?? new Map<ExecutionHostId, number>()
    for (const host of claimed) {
      hostSet.add(host)
      claims.set(host, (claims.get(host) ?? 0) + 1)
    }
    hostsByWorktree.set(id, hostSet)
    claimCountsByWorktree.set(id, claims)
  }

  const uniqueBindingsByWorkspace = new WeakMap<
    ActiveDashboardWorkspace,
    PairedHubHostBinding | null
  >()
  const uniqueBindingsByWorktree = new Map<string, PairedHubHostBinding[]>()
  const seenUniqueByWorktree = new Map<string, Set<string>>()
  for (const workspace of workspaces) {
    const id = workspace.worktree.id
    const binding = rawBindings.get(workspace) ?? null
    const claims = claimCountsByWorktree.get(id)
    const unique =
      binding && claims?.get(binding.sshHostId) === 1 && claims?.get(binding.runtimeHostId) === 1
        ? binding
        : null
    uniqueBindingsByWorkspace.set(workspace, unique)
    if (unique) {
      const uniqueKey = `${unique.runtimeHostId}\0${unique.sshHostId}`
      const seen = seenUniqueByWorktree.get(id) ?? new Set<string>()
      if (!seen.has(uniqueKey)) {
        seen.add(uniqueKey)
        seenUniqueByWorktree.set(id, seen)
        const list = uniqueBindingsByWorktree.get(id) ?? []
        list.push(unique)
        uniqueBindingsByWorktree.set(id, list)
      }
    }
  }

  return { counts, hostsByWorktree, uniqueBindingsByWorkspace, uniqueBindingsByWorktree }
}

/** Build a lazy per-snapshot lookup for unique, verified paired-HUB bindings from store catalogs. */
export function createStorePairedHubBindingLookup(
  state: DashboardWorkspaceState | undefined
): (worktreeId: string | undefined, targetHostId: string) => PairedHubHostBinding | null {
  if (!state) {
    return () => null
  }
  let index: WorktreeBindingIndex | null = null
  return (worktreeId, targetHostId) => {
    if (!worktreeId || !targetHostId) {
      return null
    }
    index ??= buildWorktreeBindingIndex(collectActiveDashboardWorkspaces(state, false))
    const targetHost = canonicalHost(targetHostId)
    const bindings = index.uniqueBindingsByWorktree.get(worktreeId) ?? []
    const matched = bindings.filter((binding) => bindingCoversHost(binding, targetHost))
    return matched.length === 1 ? matched[0] : null
  }
}

function parseConnectionEvidence(connectionId: string | null | undefined): ConnectionHostEvidence {
  if (connectionId === undefined) {
    return { kind: 'none' }
  }
  if (connectionId === null) {
    return { kind: 'exact', hostId: LOCAL_EXECUTION_HOST_ID }
  }
  const trimmed = connectionId.trim()
  if (!trimmed) {
    return { kind: 'none' }
  }
  const normalized = canonicalExecutionHostId(trimmed)
  if (normalized) {
    return { kind: 'exact', hostId: normalized }
  }
  return {
    kind: 'bare',
    ssh: toSshExecutionHostId(trimmed),
    runtime: toRuntimeExecutionHostId(trimmed)
  }
}

/**
 * Shared host-evidence matcher for Dashboard and Tower. Enforces strict `ssh:` vs `runtime:` scheme
 * isolation unless a unique, verified paired-HUB ownership binding links both hosts on this worktree.
 */
export function matchesHostEvidence(input: HostEvidenceMatchInput): boolean {
  const { targetHost, ptyHosts, tabHosts, fallbackTabHost, connectionId, candidateHosts } = input
  if (ptyHosts === 'conflict' || tabHosts === 'conflict') {
    return false
  }
  const binding = activePairedHubBinding(input.pairedHubBinding, targetHost)
  const provenHosts = [...new Set([...ptyHosts, ...tabHosts])]

  if (binding) {
    if (provenHosts.some((host) => !bindingCoversHost(binding, host))) {
      return false
    }
  } else if (provenHosts.length > 1) {
    return false
  }
  const provenHost = provenHosts[0]
  const conn = parseConnectionEvidence(connectionId)

  if (conn.kind === 'exact') {
    if (binding) {
      return bindingCoversHost(binding, conn.hostId)
    }
    if (provenHost && provenHost !== conn.hostId) {
      return false
    }
    return conn.hostId === targetHost
  }

  if (conn.kind === 'bare') {
    if (binding) {
      const matchesSsh = conn.ssh === binding.sshHostId
      const matchesRuntime = conn.runtime === binding.runtimeHostId
      if (!matchesSsh && !matchesRuntime) {
        return false
      }
      if (provenHosts.length > 0) {
        return true
      }
      if (candidateHosts) {
        if (matchesSsh && !matchesRuntime && candidateHosts.has(conn.runtime)) {
          return false
        }
        if (matchesRuntime && !matchesSsh && candidateHosts.has(conn.ssh)) {
          return false
        }
      }
      return true
    }
    if (provenHost) {
      if (provenHost !== conn.ssh && provenHost !== conn.runtime) {
        return false
      }
      return provenHost === targetHost
    }
    if (candidateHosts && candidateHosts.has(conn.ssh) && candidateHosts.has(conn.runtime)) {
      return false
    }
    return targetHost === conn.runtime || targetHost === conn.ssh
  }

  if (provenHosts.length > 0) {
    return binding ? true : provenHost === targetHost
  }
  if (fallbackTabHost) {
    return binding ? bindingCoversHost(binding, fallbackTabHost) : fallbackTabHost === targetHost
  }
  return input.onNoEvidence()
}
