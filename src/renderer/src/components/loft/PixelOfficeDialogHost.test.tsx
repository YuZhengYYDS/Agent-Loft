// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { OfficeButton } from './OfficeButton'
import { PixelOfficeDialogHost } from './PixelOfficeDialogHost'
import { closePixelOffice, openPixelOffice } from './pixel-office-dialog-state'

vi.mock('./PixelOffice', () => ({
  default: ({
    onLeave,
    initialSelection
  }: {
    onLeave: () => void
    initialSelection?: string | null
  }) => (
    <div data-testid="mock-pixel-office" data-initial-selection={initialSelection ?? ''}>
      <button type="button" onClick={onLeave}>
        Leave Pixel Office
      </button>
    </div>
  )
}))

describe('PixelOfficeDialogHost across secondary/tab and main windows', () => {
  beforeEach(() => {
    closePixelOffice()
  })

  afterEach(() => {
    cleanup()
    closePixelOffice()
  })

  it('opens PixelOffice with focusMemberId in a secondary/tab window even when OfficeButton is not mounted', async () => {
    render(<PixelOfficeDialogHost />)

    expect(screen.queryByTestId('mock-pixel-office')).toBeNull()

    act(() => {
      openPixelOffice({ memberId: 'member-42' })
    })

    const office = await screen.findByTestId('mock-pixel-office')
    expect(office.getAttribute('data-initial-selection')).toBe('member-42')

    fireEvent.click(screen.getByRole('button', { name: 'Leave Pixel Office' }))
    expect(screen.queryByTestId('mock-pixel-office')).toBeNull()
  })

  it('mounts PixelOffice exactly once when both OfficeButton and PixelOfficeDialogHost exist in the main window', async () => {
    render(
      <>
        <OfficeButton compact={false} />
        <PixelOfficeDialogHost />
      </>
    )

    fireEvent.click(document.querySelector<HTMLButtonElement>('[data-loft-office]')!)
    const instances = await screen.findAllByTestId('mock-pixel-office')
    expect(instances).toHaveLength(1)
  })
})
