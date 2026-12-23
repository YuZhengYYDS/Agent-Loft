import { useTranslate } from '@/i18n/use-translate'
import icon from './loft.svg'
import { openPixelOffice } from './pixel-office-dialog-state'

export function OfficeButton({ compact }: { compact: boolean }): React.JSX.Element {
  const label = useTranslate()('tower.title', 'Pixel Office')
  return (
    <button
      type="button"
      title={`Agent Loft · ${label}`}
      aria-label={label}
      data-loft-office=""
      onClick={() => openPixelOffice()}
      className="titlebar-app-name hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
    >
      <img className="size-4 shrink-0" src={icon} alt="" />
      {!compact && <span className="titlebar-app-name-main">{label}</span>}
    </button>
  )
}
