import { describe, expect, it } from 'vitest'
import {
  LEGACY_EPHEMERAL_VM_CHECKOUT_MODE,
  LEGACY_EPHEMERAL_VM_CONNECTION_TYPE,
  LEGACY_EXTERNAL_CONVERSATION_TURN,
  LEGACY_LINEAR_MODE
} from '../../shared/legacy/orca-persisted-names'
import { EphemeralVmRecipeResultSchema } from '../../shared/remote-runtime/ephemeral-vm-recipes/ephemeral-vm-recipes'
import { parseLoftYaml } from '../../shared/workspace-setup/loft-yaml'
import { parsePluginVmRecipeArtifact } from '../../shared/plugins/artifacts/plugin-vm-recipe-artifact'
import { TaskResumeState } from '../../shared/rpc-contract/client-ui/task-resume-state-params'
import { parseExternalConversationLink } from '../external-conversations/external-conversation-link-parser'

// Values 1.7.x wrote where 1.8.0 still reads them: written by people (agent-loft.yaml, recipe
// output), sent by a 1.7.x client, or inside data rewritten on its next change.

describe('1.7.x values 1.8.0 still reads', () => {
  it('reads the old worktree checkout mode in agent-loft.yaml as the new one', () => {
    const hooks = parseLoftYaml(
      `environmentRecipes:\n  - id: box\n    name: Box\n    create: ./create.sh\n    checkoutMode: ${LEGACY_EPHEMERAL_VM_CHECKOUT_MODE}\n`
    )
    expect(hooks?.environmentRecipes?.[0]?.checkoutMode).toBe('loft-worktree')
    expect(hooks?.environmentRecipeDiagnostics).toBeUndefined()
  })

  it('refuses the old checkout mode in a plugin recipe, naming the new one', () => {
    const artifact = (checkoutMode: string) =>
      JSON.stringify({ schemaVersion: 1, id: 'box', name: 'Box', create: './c.sh', checkoutMode })
    expect(parsePluginVmRecipeArtifact(artifact('loft-worktree')).checkoutMode).toBe(
      'loft-worktree'
    )
    expect(() => parsePluginVmRecipeArtifact(artifact(LEGACY_EPHEMERAL_VM_CHECKOUT_MODE))).toThrow(
      `This plugin uses the old plugin API (checkoutMode "${LEGACY_EPHEMERAL_VM_CHECKOUT_MODE}"); update it to checkoutMode "loft-worktree"`
    )
  })

  it('reads a recipe result naming the old server connection as the new one', () => {
    const result = EphemeralVmRecipeResultSchema.parse({
      schemaVersion: 1,
      connection: { type: LEGACY_EPHEMERAL_VM_CONNECTION_TYPE, pairingCode: 'p', projectRoot: '/w' }
    })
    expect(result).toEqual({
      schemaVersion: 1,
      connection: { type: 'loft-server', pairingCode: 'p', projectRoot: '/w' }
    })
  })

  it("reads a 1.7.x client's Linear mode as the new one", () => {
    expect(TaskResumeState.parse({ linearMode: LEGACY_LINEAR_MODE })).toEqual({
      linearMode: 'in-loft'
    })
  })

  it("reads a 1.7.x link's last turn as Agent Loft's", () => {
    const link = parseExternalConversationLink({
      source: 'slack',
      externalId: 'C1',
      sessionId: 's1',
      agent: 'claude',
      paneKey: 'p1',
      lastTurn: LEGACY_EXTERNAL_CONVERSATION_TURN,
      createdAt: 1
    })
    expect(link?.lastTurn).toBe('loft')
  })
})
