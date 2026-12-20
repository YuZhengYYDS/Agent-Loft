import { getEphemeralVmRecipeResultCheckoutMode } from './ephemeral-vm-recipes'
import { LOFT_WORKTREE_CHECKOUT_MODE } from './ephemeral-vm-loft-values'
import type { EphemeralVmRecipeResult } from './ephemeral-vm-recipes'
import type { LoftVmRecipe } from '../../workspace-setup/loft-yaml-hook-types'
import { ephemeralVmFailure, type EphemeralVmFailure } from './ephemeral-vm-failure-copy'

export function getEphemeralVmRecipeResultSchemaVersion(recipe: LoftVmRecipe): 1 | 2 {
  return recipe.checkoutMode === 'provisioned-root' ? 2 : 1
}

export function getEphemeralVmRecipeCheckoutModeFailure(
  recipe: LoftVmRecipe,
  result: EphemeralVmRecipeResult
): EphemeralVmFailure | null {
  const configuredMode = recipe.checkoutMode ?? LOFT_WORKTREE_CHECKOUT_MODE
  const resultMode = getEphemeralVmRecipeResultCheckoutMode(result)
  if (configuredMode === resultMode) {
    return null
  }
  return ephemeralVmFailure(
    configuredMode === 'provisioned-root'
      ? 'provisionedRootResultRequired'
      : 'provisionedRootNotConfigured'
  )
}
