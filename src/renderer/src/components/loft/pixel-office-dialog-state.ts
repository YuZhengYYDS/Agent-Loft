import { useSyncExternalStore } from 'react'

export type PixelOfficeOpenRequest = {
  /** Optional tower memberId to focus when opening from outside (for example the Office chat header). */
  readonly memberId?: string
}

export type PixelOfficeDialogSnapshot = {
  readonly open: boolean
  readonly request: PixelOfficeOpenRequest | null
}

const CLOSED_SNAPSHOT: PixelOfficeDialogSnapshot = Object.freeze({ open: false, request: null })

let snapshot: PixelOfficeDialogSnapshot = CLOSED_SNAPSHOT
const listeners = new Set<() => void>()

function emit(): void {
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function readSnapshot(): PixelOfficeDialogSnapshot {
  return snapshot
}

/** Opens the Pixel Office dialog from outside OfficeButton (Office sidebar empty state, chat header, etc.). */
export function openPixelOffice(request?: PixelOfficeOpenRequest): void {
  snapshot = { open: true, request: request ?? null }
  emit()
}

export function closePixelOffice(): void {
  if (!snapshot.open && snapshot.request === null) {
    return
  }
  snapshot = CLOSED_SNAPSHOT
  emit()
}

export function setPixelOfficeOpen(open: boolean): void {
  if (open) {
    openPixelOffice()
  } else {
    closePixelOffice()
  }
}

export function usePixelOfficeDialogState(): PixelOfficeDialogSnapshot {
  return useSyncExternalStore(subscribe, readSnapshot, readSnapshot)
}
