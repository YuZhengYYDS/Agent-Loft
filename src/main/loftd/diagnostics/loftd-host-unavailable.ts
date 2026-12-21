// Remember repeatable deployment refusals per app version; host-fixable settings must be reprobed.

export class LoftdHostUnsupportedError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'LoftdHostUnsupportedError'
  }
}

export class LoftdArtifactsUnavailableError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'LoftdArtifactsUnavailableError'
  }
}

export class LoftdStdioBridgeUnavailableError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'LoftdStdioBridgeUnavailableError'
  }
}

export const LOFTD_TUNNEL_UNAVAILABLE_REASON = 'ssh_tunnel_unavailable'
export const LOFTD_WINDOWS_LAUNCH_REFUSED_CODE = 'loftd_windows_launch_refused'
export const LOFTD_WINDOWS_COMMAND_LINE_UNSAFE_CODE = 'loftd_windows_command_line_unsafe'

export type LoftdHostUnavailableReason =
  | 'unsupported_host'
  | 'artifacts_unavailable'
  | 'libc_unidentified'
  | 'runtime_self_test'
  | 'runtime_noexec'
  | 'windows_build_unsupported'
  | 'windows_no_extractor'
  | 'security_software'
  | 'native_preflight'
  | typeof LOFTD_TUNNEL_UNAVAILABLE_REASON

const UNAVAILABLE_BY_ERROR_NAME: Record<string, LoftdHostUnavailableReason> = {
  LoftdHostUnsupportedError: 'unsupported_host',
  LoftdArtifactsUnavailableError: 'artifacts_unavailable',
  LoftdRemoteLaunchUnsupportedError: 'unsupported_host',
  UnidentifiedHostLibcError: 'libc_unidentified',
  RemoteNodeRuntimeSelfTestError: 'runtime_self_test',
  RemoteNodeRuntimeNoexecError: 'runtime_noexec',
  RemoteWindowsBuildUnsupportedError: 'windows_build_unsupported',
  RemoteNodeRuntimeNoExtractorError: 'windows_no_extractor',
  RemoteNodeRuntimeSecurityModifiedError: 'security_software',
  LoftdStdioBridgeUnavailableError: LOFTD_TUNNEL_UNAVAILABLE_REASON,
  LoftdWindowsLaunchRefusedError: 'unsupported_host',
  LoftdWindowsCommandLineError: 'unsupported_host'
}

// Native preflight, PTY self-test and permanent Windows refusals repeat; transient races do not.
const UNAVAILABLE_BY_DEFERRAL_CODE: Record<string, LoftdHostUnavailableReason> = {
  loftd_candidate_preflight_failed: 'native_preflight',
  loftd_activation_pty_self_test_failed: 'native_preflight',
  [LOFTD_WINDOWS_LAUNCH_REFUSED_CODE]: 'unsupported_host',
  [LOFTD_WINDOWS_COMMAND_LINE_UNSAFE_CODE]: 'unsupported_host'
}

// Reprobed on every connect, so fixing or upgrading the host needs no new Agent Loft version.
const FIXABLE_ON_HOST: ReadonlySet<string> = new Set<LoftdHostUnavailableReason>([
  'runtime_noexec',
  'windows_build_unsupported',
  'windows_no_extractor'
])

export function isLoftdHostUnavailableFixableOnHost(reason: string): boolean {
  return FIXABLE_ON_HOST.has(reason)
}

export function loftdCandidateLaunchFailureCode(error: unknown): string {
  const code = error instanceof Error && 'code' in error ? error.code : undefined
  return code === LOFTD_WINDOWS_LAUNCH_REFUSED_CODE ||
    code === LOFTD_WINDOWS_COMMAND_LINE_UNSAFE_CODE
    ? code
    : 'loftd_candidate_launch_failed'
}

export function classifyLoftdHostUnavailable(failure: unknown): LoftdHostUnavailableReason | null {
  if (failure instanceof Error) {
    return UNAVAILABLE_BY_ERROR_NAME[failure.name] ?? null
  }
  if (failure && typeof failure === 'object' && 'code' in failure) {
    const code = failure.code
    return typeof code === 'string' ? (UNAVAILABLE_BY_DEFERRAL_CODE[code] ?? null) : null
  }
  return null
}
