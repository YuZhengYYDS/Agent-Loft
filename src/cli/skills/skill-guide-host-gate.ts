import type { HandlerContext } from '../dispatch/dispatch'

// Guides wrap feature-specific text in these blocks so agents only learn features the host has on.
export const GUIDE_HOST_CAPABILITIES = [
  'artifact-publishing',
  'skill-publishing',
  'slack-connector'
] as const
export type GuideHostCapability = (typeof GUIDE_HOST_CAPABILITIES)[number]

// Whole references about a cloud feature, keyed by reference name rather than by the skill folder
// that holds them, so a renamed CLI skill (orca-cli, agent-loft-cli) keeps them withheld.
const REFERENCE_HOST_CAPABILITIES: Readonly<Record<string, GuideHostCapability>> = {
  'slack-cards': 'slack-connector'
}

/** The host feature a whole reference covers; null when the reference is always served. */
export function referenceHostCapability(reference: string): GuideHostCapability | null {
  return Object.hasOwn(REFERENCE_HOST_CAPABILITIES, reference)
    ? REFERENCE_HOST_CAPABILITIES[reference]!
    : null
}

const HOST_CAPABILITY_BLOCK =
  /<!-- host-capability: ([a-z-]+) -->\n+([\s\S]*?)\n+<!-- \/host-capability -->(\n*)/g

export function hasHostCapabilityBlocks(markdown: string): boolean {
  return markdown.includes('<!-- host-capability: ')
}

export function filterHostCapabilityBlocks(markdown: string, enabled: ReadonlySet<string>): string {
  return markdown.replace(HOST_CAPABILITY_BLOCK, (_block, name: string, body: string, tail) =>
    enabled.has(name) ? `${body}${tail}` : ''
  )
}

/** Local Agent Loft builds unconditionally disable cloud artifact and skill publishing and Slack
 *  connector guides, even when a host still has legacy sharing settings saved. */
export async function readEnabledHostCapabilities(
  _ctx: HandlerContext
): Promise<ReadonlySet<GuideHostCapability>> {
  return new Set<GuideHostCapability>()
}
