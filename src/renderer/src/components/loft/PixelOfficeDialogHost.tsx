import { lazy, Suspense } from 'react'
import { Dialog } from '@/components/ui/dialog'
import {
  closePixelOffice,
  setPixelOfficeOpen,
  usePixelOfficeDialogState
} from './pixel-office-dialog-state'

const PixelOffice = lazy(() => import('./PixelOffice'))

/**
 * Single per-window host for the Pixel Office dialog so main, secondary, and tab windows all
 * respond to `openPixelOffice()` without double-mounting in the main window.
 */
export function PixelOfficeDialogHost(): React.JSX.Element | null {
  const { open, request } = usePixelOfficeDialogState()
  if (!open) {
    return null
  }
  return (
    <Dialog open onOpenChange={setPixelOfficeOpen}>
      <Suspense fallback={null}>
        <PixelOffice onLeave={closePixelOffice} initialSelection={request?.memberId ?? null} />
      </Suspense>
    </Dialog>
  )
}
