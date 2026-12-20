let listener: (environmentId: string) => void | Promise<void> = () => {}

export function setManagedLoftdPairingRepairedListener(
  next: (environmentId: string) => void | Promise<void>
): void {
  listener = next
}

export function notifyManagedLoftdPairingRepaired(environmentId: string): void | Promise<void> {
  return listener(environmentId)
}
