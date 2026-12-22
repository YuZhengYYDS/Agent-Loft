import { useEffect, useState } from 'react'
import { onBotDocumentVisibilityChange } from '@/components/bots/bot-visibility-listener'
import { prefersReducedMotion, readDocumentTheme } from './tower-ui-helpers'

function isDocumentVisible(): boolean {
  return typeof document === 'undefined' ? true : document.visibilityState !== 'hidden'
}

export function useTowerEnvironment(): {
  theme: 'light' | 'dark'
  reducedMotion: boolean
  documentVisible: boolean
} {
  const [theme, setTheme] = useState<'light' | 'dark'>(readDocumentTheme)
  const [reducedMotion, setReducedMotion] = useState(prefersReducedMotion)
  const [documentVisible, setDocumentVisible] = useState(isDocumentVisible)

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

  useEffect(() => {
    if (typeof document === 'undefined') {
      return
    }
    const sync = (): void => setDocumentVisible(isDocumentVisible())
    sync()
    return onBotDocumentVisibilityChange(sync)
  }, [])

  return { theme, reducedMotion, documentVisible }
}
