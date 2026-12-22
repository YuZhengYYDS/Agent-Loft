import { useLayoutEffect, useRef } from 'react'
import type {
  SceneOptions,
  StripSceneHandle,
  TowerSceneModule
} from '../scene/tower-scene-contract'

export function TowerStrip({
  kind,
  scene,
  options,
  visible,
  cssWidth,
  cssHeight
}: {
  kind: 'roof' | 'ground'
  scene: TowerSceneModule
  options: SceneOptions
  visible: boolean
  cssWidth: number
  cssHeight: number
}): React.JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const handleRef = useRef<StripSceneHandle | null>(null)
  const initialOptionsRef = useRef(options)
  const visibleRef = useRef(visible)

  useLayoutEffect(() => {
    initialOptionsRef.current = options
    visibleRef.current = visible
  }, [options, visible])

  useLayoutEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) {
      return
    }
    const handle =
      kind === 'roof'
        ? scene.mountRoof(canvas, initialOptionsRef.current)
        : scene.mountGround(canvas, initialOptionsRef.current)
    handle.setVisible(visibleRef.current)
    handleRef.current = handle
    return () => {
      handle.destroy()
      handleRef.current = null
    }
  }, [kind, scene])

  useLayoutEffect(() => {
    handleRef.current?.update(options)
  }, [options])

  useLayoutEffect(() => {
    handleRef.current?.setVisible(visible)
  }, [visible])

  return (
    <canvas
      ref={canvasRef}
      data-tower-strip={kind}
      aria-hidden="true"
      className="tower-pixelated block shrink-0"
      style={{ width: cssWidth, height: cssHeight }}
    />
  )
}
