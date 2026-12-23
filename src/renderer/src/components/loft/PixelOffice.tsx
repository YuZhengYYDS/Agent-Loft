import { pixelPeople } from '@/lib/pixel-people/pixel-people'
import { useTowerActions, useTowerCollabEvents, useTowerView } from './data/use-tower-view'
import { towerScene } from './scene/tower-scene'
import { TowerShell } from './ui/TowerShell'

export default function PixelOffice({
  onLeave,
  initialSelection = null
}: {
  onLeave: () => void
  initialSelection?: string | null
}): React.JSX.Element {
  const view = useTowerView()
  const actions = useTowerActions()
  const subscribeCollab = useTowerCollabEvents()
  return (
    <TowerShell
      view={view}
      actions={actions}
      scene={towerScene}
      people={pixelPeople}
      subscribeCollab={subscribeCollab}
      onLeave={onLeave}
      initialSelection={initialSelection}
    />
  )
}
