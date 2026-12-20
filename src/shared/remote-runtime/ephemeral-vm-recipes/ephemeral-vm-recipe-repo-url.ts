import { stripCredentialsFromMessage } from '../../git/remotes/git-remote-error'
import type { LoftVmRecipe } from '../../workspace-setup/loft-yaml-hook-types'

export function getProvisionedRootRecipeRepoUrl(
  checkoutMode: LoftVmRecipe['checkoutMode'],
  remoteUrl: string | undefined
): string | undefined {
  if (checkoutMode !== 'provisioned-root' || !remoteUrl) {
    return undefined
  }
  return stripCredentialsFromMessage(remoteUrl)
}
