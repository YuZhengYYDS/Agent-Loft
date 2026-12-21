import { PRODUCT_VERSION } from '../../shared/loft-build'

/** Left where a 1.7.x host folder was, so a 1.7.x desktop fails on it before writing anything. */
export function hostFolderMovedNotice(movedTo: string): string {
  return (
    `Agent Loft ${PRODUCT_VERSION} moved this folder to ${movedTo}.\n` +
    `Update every computer that connects to this host to Agent Loft ${PRODUCT_VERSION} or later.\n`
  )
}
