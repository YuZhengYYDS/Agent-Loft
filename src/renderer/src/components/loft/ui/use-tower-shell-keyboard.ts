// Shell-level keyboard shortcuts (immediate /, Arrow*, PageUp/PageDown) and focus restoration across modals/search.
import { useCallback, useEffect, useRef } from 'react'
import type { TowerFloorView, TowerMemberView } from '../tower-view-contract'
import type { TowerViewportHandle } from './TowerViewport'
import {
  captureTowerFocusAnchor,
  resolveDefaultSeatKey,
  scheduleTowerFocusRestore,
  type TowerFocusAnchor,
  type TowerFocusRestoreHandle
} from './tower-focus-restore'
import {
  isEditableKeyboardTarget,
  type ArrowDirection,
  type PageDirection
} from './tower-navigation'

export type UseTowerShellKeyboardOptions = {
  floors: readonly TowerFloorView[]
  selectedMember: TowerMemberView | null
  searchOpen: boolean
  addMemberOpen: boolean
  badgeSubDialogOpen: boolean
  dialogRootRef: React.RefObject<HTMLDivElement | null>
  viewportRef: React.RefObject<TowerViewportHandle | null>
  setSearchOpen: (open: boolean) => void
}

export function useTowerShellKeyboard({
  floors,
  selectedMember,
  searchOpen,
  addMemberOpen,
  badgeSubDialogOpen,
  dialogRootRef,
  viewportRef,
  setSearchOpen
}: UseTowerShellKeyboardOptions) {
  const modalAnchorRef = useRef<TowerFocusAnchor | null>(null)
  const searchAnchorRef = useRef<TowerFocusAnchor | null>(null)
  const focusRestoreRef = useRef<TowerFocusRestoreHandle | null>(null)
  const overlayOpenRef = useRef(false)
  overlayOpenRef.current = addMemberOpen || badgeSubDialogOpen || searchOpen

  useEffect(() => () => focusRestoreRef.current?.cancel(), [])

  const restoreFocusTo = useCallback(
    (anchor: TowerFocusAnchor | null, preventScroll = false) => {
      focusRestoreRef.current?.cancel()
      focusRestoreRef.current = scheduleTowerFocusRestore({
        anchor,
        getOfficeRoot: () => dialogRootRef.current,
        focusSeat: (seatKey, noScroll) =>
          viewportRef.current?.focusSeat(seatKey, noScroll) ?? false,
        preventScroll,
        shouldSkip: () => overlayOpenRef.current
      })
    },
    [dialogRootRef, viewportRef]
  )

  const captureModalOpener = useCallback((seat?: { floor: number; seatKey: string }) => {
    focusRestoreRef.current?.cancel()
    const active = document.activeElement instanceof HTMLElement ? document.activeElement : null
    modalAnchorRef.current = seat
      ? { element: active, seatKey: seat.seatKey, floor: seat.floor }
      : captureTowerFocusAnchor(active)
  }, [])

  const restoreModalOpener = useCallback(() => {
    overlayOpenRef.current = false
    restoreFocusTo(modalAnchorRef.current)
  }, [restoreFocusTo])

  const handleSearchOpenChange = useCallback(
    (nextOpen: boolean) => {
      if (nextOpen) {
        if (!searchOpen) {
          searchAnchorRef.current = captureTowerFocusAnchor(document.activeElement)
        }
        overlayOpenRef.current = true
        setSearchOpen(true)
        return
      }
      overlayOpenRef.current = addMemberOpen || badgeSubDialogOpen
      setSearchOpen(false)
      const anchor = searchAnchorRef.current
      searchAnchorRef.current = null
      if (anchor) {
        // Closing search without picking must preserve exact scroll position and selected member.
        restoreFocusTo(anchor, true)
      }
    },
    [addMemberOpen, badgeSubDialogOpen, restoreFocusTo, searchOpen, setSearchOpen]
  )

  const focusSelectedMemberSeat = useCallback(
    (member: TowerMemberView | null) => {
      if (!member) {
        return
      }
      // Clear pending search opener so picking a match focuses the chosen seat instead of the search trigger.
      searchAnchorRef.current = null
      overlayOpenRef.current = addMemberOpen || badgeSubDialogOpen
      const seatKey =
        member.isCommander || member.seat === null ? 'commander' : `${member.floor}-${member.seat}`
      restoreFocusTo({ element: null, seatKey, floor: member.floor })
    },
    [addMemberOpen, badgeSubDialogOpen, restoreFocusTo]
  )

  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      if (addMemberOpen || badgeSubDialogOpen || isEditableKeyboardTarget(event.target)) {
        return
      }
      if (event.key === '/' && !event.metaKey && !event.ctrlKey && !event.altKey) {
        event.preventDefault()
        handleSearchOpenChange(true)
        return
      }
      if (
        searchOpen ||
        (event.target instanceof HTMLElement &&
          (event.target.classList.contains('tower-body') ||
            event.target.classList.contains('tower-stage') ||
            event.target.closest(
              '[data-tower-seat], .tower-side-panel, [role="menu"], [role="listbox"], [role="combobox"], [role="tablist"]'
            )))
      ) {
        return
      }
      if (
        event.key === 'ArrowLeft' ||
        event.key === 'ArrowRight' ||
        event.key === 'ArrowUp' ||
        event.key === 'ArrowDown' ||
        event.key === 'PageUp' ||
        event.key === 'PageDown'
      ) {
        const startSeatKey = resolveDefaultSeatKey(floors, selectedMember)
        if (
          startSeatKey &&
          viewportRef.current?.navigateFromSeat(
            startSeatKey,
            event.key as ArrowDirection | PageDirection
          )
        ) {
          event.preventDefault()
        }
      }
    },
    [
      addMemberOpen,
      badgeSubDialogOpen,
      floors,
      handleSearchOpenChange,
      searchOpen,
      selectedMember,
      viewportRef
    ]
  )

  return {
    captureModalOpener,
    restoreModalOpener,
    handleSearchOpenChange,
    focusSelectedMemberSeat,
    handleKeyDown
  }
}
