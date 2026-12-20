import type { LoftdMigrationCatalogState } from '../../../../shared/loftd-migration/loftd-migration-manifest'

export async function resolveDurableLoftdCatalogMutation(
  mutate: () => Promise<LoftdMigrationCatalogState>,
  read: () => Promise<LoftdMigrationCatalogState>,
  accepted: (state: LoftdMigrationCatalogState) => boolean
) {
  try {
    return await mutate()
  } catch (mutationError) {
    let observed: LoftdMigrationCatalogState
    try {
      observed = await read()
    } catch {
      throw mutationError
    }
    if (!accepted(observed)) {
      throw mutationError
    }
  }
  // State reads may reflect unflushed mutations; an idempotent acknowledgment proves durability.
  return mutate()
}
