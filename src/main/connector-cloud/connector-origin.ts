export const DEFAULT_CONNECTOR_ORIGIN = ''

export function resolveConnectorOrigin(_env: NodeJS.ProcessEnv, _packaged: boolean): string {
  throw new Error('Cloud services are unavailable in Agent Loft.')
}
