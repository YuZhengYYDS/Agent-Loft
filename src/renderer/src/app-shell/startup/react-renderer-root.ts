import { createRoot, type Root } from 'react-dom/client'

type RendererRootHotData = {
  loftRendererRoot?: Root
}

export function getOrCreateRendererRoot(
  container: HTMLElement,
  hotData?: RendererRootHotData
): Root {
  const existingRoot = hotData?.loftRendererRoot
  if (existingRoot) {
    return existingRoot
  }
  const root = createRoot(container)
  if (hotData) {
    hotData.loftRendererRoot = root
  }
  return root
}
