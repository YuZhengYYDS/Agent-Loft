// External links only. IPC names and internal resource protocols have separate identities.
export function isExternalLinkProtocol(protocol: string): boolean {
  return protocol === 'agent-loft:' || protocol === 'orca:'
}

export function startsWithExternalLink(value: string): boolean {
  return /^(?:agent-loft|orca):\/\//i.test(value)
}
