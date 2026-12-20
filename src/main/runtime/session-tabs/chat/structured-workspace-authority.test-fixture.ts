import type { LoftRuntimeService } from '../../loft-runtime'

export const availableRevealWorkspace: LoftRuntimeService['prepareStructuredAgentSessionRevealWorkspace'] =
  async () => ({
    current: () => true,
    check: () => {},
    release: Object.assign(() => {}, { isCurrent: () => true })
  })
