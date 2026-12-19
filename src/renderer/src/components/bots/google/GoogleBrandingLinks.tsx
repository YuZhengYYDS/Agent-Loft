// @protected-copy scope=file
// A language pack must not direct OAuth setup to someone else's domain.
import { useTranslate } from '@/i18n/use-translate'

export function GoogleBrandingLinks(): React.JSX.Element {
  const t = useTranslate()
  return (
    <p className="text-xs text-muted-foreground">
      {t(
        'loft.google.personalAppDomain',
        'Use your own application home page, privacy policy and authorized domain.'
      )}
    </p>
  )
}
