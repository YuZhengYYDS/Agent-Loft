export type LoftWorkspaceLayout = {
  path: string
  nestWorkspaces: boolean
}

export function normalizeWorkspaceDirHistory(value: unknown): LoftWorkspaceLayout[] {
  return Array.isArray(value) ? value.filter(isLoftWorkspaceLayout) : []
}

function isLoftWorkspaceLayout(value: unknown): value is LoftWorkspaceLayout {
  return (
    typeof value === 'object' &&
    value !== null &&
    'path' in value &&
    typeof value.path === 'string' &&
    'nestWorkspaces' in value &&
    typeof value.nestWorkspaces === 'boolean'
  )
}
