import { useEffect, useState } from 'react'
import { prefersReducedMotion, readDocumentTheme } from './tower-ui-helpers'

export function useTowerEnvironment(): { theme: 'light' | 'dark'; reducedMotion: boolean } {
  const [theme, setTheme] = useState<'light' | 'dark'>(readDocumentTheme)
  const [reducedMotion, setReducedMotion] = useState(prefersReducedMotion)

  useEffect(() => {
    if (typeof document === 'undefined') {
      return
    }
    const sync = (): void => setTheme(readDocumentTheme())
    sync()
    const observer = new MutationObserver(sync)
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return
    }
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onChange = (): void => setReducedMotion(media.matches)
    onChange()
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [])

  return { theme, reducedMotion }
}
