import type { SqliteMigration } from '../sqlite/sqlite-schema-write-floor'
import { LEGACY_ACTOR_KIND } from '../../shared/legacy/orca-persisted-names'
import { LOFT_ITEM_ACTOR_KIND } from '../../shared/bots/bot-item-actor-kind'

/** 1.8.0: events Agent Loft itself made say `loft`. The old check-back index named the old kind.
 *  The floor stays: readers map the old kind, and running 1.7.x again is unsupported anyway. */
export const BOT_ITEMS_LOFT_ACTOR_STEP: SqliteMigration = {
  raisesWriteFloor: false,
  sql: `
  DROP INDEX IF EXISTS idx_item_events_waiting_check_back;
  UPDATE item_events SET actor = json_set(actor, '$.kind', '${LOFT_ITEM_ACTOR_KIND}')
    WHERE json_valid(actor) AND json_extract(actor, '$.kind') = '${LEGACY_ACTOR_KIND}';
`
}
