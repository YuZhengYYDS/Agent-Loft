export function resolveDiagnosticBuildTokenEndpoint(): string | null {
  const endpoint =
    typeof LOFT_DIAGNOSTICS_TOKEN_URL !== 'undefined'
      ? LOFT_DIAGNOSTICS_TOKEN_URL
      : ((globalThis as { LOFT_DIAGNOSTICS_TOKEN_URL?: string | null })
          .LOFT_DIAGNOSTICS_TOKEN_URL ?? null)
  return typeof endpoint === 'string' && endpoint.length > 0 ? endpoint : null
}

export function resolveDiagnosticBuildIdentity(): 'stable' | 'rc' | null {
  const ident =
    typeof LOFT_BUILD_IDENTITY !== 'undefined'
      ? LOFT_BUILD_IDENTITY
      : ((globalThis as { LOFT_BUILD_IDENTITY?: 'stable' | 'rc' | null }).LOFT_BUILD_IDENTITY ??
        null)
  return ident === 'stable' || ident === 'rc' ? ident : null
}

export function resolveDiagnosticTokenEndpoint(): string | null {
  const buildEndpoint = resolveDiagnosticBuildTokenEndpoint()
  // Pin official builds to the support endpoint named by the UI, regardless of user environment.
  if (resolveDiagnosticBuildIdentity()) {
    return buildEndpoint
  }
  const fromEnv =
    process.env.AGENT_LOFT_DIAGNOSTICS_TOKEN_URL ?? process.env.LOFT_DIAGNOSTICS_TOKEN_URL
  if (fromEnv && fromEnv.length > 0) {
    return fromEnv
  }
  return buildEndpoint
}

export function resolveDiagnosticLoftChannel(): 'stable' | 'rc' | 'dev' {
  const ident = resolveDiagnosticBuildIdentity()
  if (ident === 'stable' || ident === 'rc') {
    return ident
  }
  return 'dev'
}
