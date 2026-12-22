import { lazy, Suspense, useState } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { Dialog, DialogTrigger } from '@/components/ui/dialog'
import icon from './loft.svg'

const PixelOffice = lazy(() => import('./PixelOffice'))

export function OfficeButton({ compact }: { compact: boolean }): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const label = useTranslate()('tower.title', 'Pixel Office')
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button
          type="button"
          title={`Agent Loft · ${label}`}
          aria-label={label}
          data-loft-office=""
          className="titlebar-app-name hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
        >
          <img className="size-4 shrink-0" src={icon} alt="" />
          {!compact && <span className="titlebar-app-name-main">{label}</span>}
        </button>
      </DialogTrigger>
      {open && (
        <Suspense fallback={null}>
          <PixelOffice onLeave={() => setOpen(false)} />
        </Suspense>
      )}
    </Dialog>
  )
}
