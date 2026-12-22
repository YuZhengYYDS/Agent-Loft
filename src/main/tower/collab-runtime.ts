// Living Pixel Tower: the collaboration source on this computer's runtime. Started with the tower
// service, so nothing is observed while the tower is not open.
import { join } from 'node:path'
import { runtimeBotGroups } from '../bots/bot-group-runtime'
import { botOfSession } from '../bots/bot-session-tabs'
import type { LoftRuntimeService } from '../runtime/loft-runtime'
import {
  setTowerCollabListeningChanged,
  towerCollabListening,
  towerCollabListeningCycle
} from './collab-listeners'
import { createTowerCollabMarksFile, TOWER_COLLAB_MARKS_FILE_NAME } from './collab-marks'
import { setTowerCollabObserver } from './collab-orchestration-hook'
import { TowerCollabSource } from './collab-source'
import type { TowerService } from './tower-service'

/** Resolves to what stops it. */
export async function startTowerCollab(
  runtime: LoftRuntimeService,
  tower: TowerService,
  directory: string
): Promise<() => void> {
  const source = await TowerCollabSource.open({
    tower,
    bots: {
      bots: () => runtime.bots.list(),
      groupMemberBot: (sessionId) =>
        runtimeBotGroups(runtime).store.memberOf(sessionId)?.member.botId ?? null,
      homeChatBot: (sessionId) => botOfSession(runtime.bots, sessionId)?.id ?? null
    },
    marks: createTowerCollabMarksFile(join(directory, TOWER_COLLAB_MARKS_FILE_NAME)),
    items: () => runtime.botItems.existingStore(false),
    listening: towerCollabListening,
    listeningCycle: towerCollabListeningCycle
  })
  setTowerCollabObserver({
    wanted: towerCollabListening,
    observe: (db, observation) => source.observe(db, observation)
  })
  setTowerCollabListeningChanged(() => void source.listeningChanged())
  // A change while the source opened was not announced; its cycle number says so.
  void source.listeningChanged()
  const stopItems = runtime.onClientEvent(
    (event) => {
      if (event.type === 'botsChanged') {
        void source.itemsChanged(event)
      }
    },
    { consumesTerminalSideEffects: false }
  )
  return () => {
    stopItems()
    setTowerCollabListeningChanged(null)
    setTowerCollabObserver(null)
    source.dispose()
  }
}
