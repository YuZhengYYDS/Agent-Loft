import type { TowerCollabEvent } from './tower-collab-contract'
import type { TowerIntent, TowerIntentResult, TowerState } from './tower-state-contract'

export type TowerBridge = {
  getState(): Promise<TowerState>
  apply(intent: TowerIntent): Promise<TowerIntentResult>
  onChanged(listener: (state: TowerState) => void): () => void
  onCollabEvent(listener: (event: TowerCollabEvent) => void): () => void
}
