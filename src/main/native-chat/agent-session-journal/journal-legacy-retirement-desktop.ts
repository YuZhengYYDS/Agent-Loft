import type { OrcadInstanceLock } from '../../loftd/instance-lock/loftd-instance-lock-hold'

// Only Electron preflight can nominate its acquired lock. Other hosts still run the proof.
let desktop: OrcadInstanceLock | undefined

export async function setJournalRetirementDesktop(
  lock: OrcadInstanceLock,
  packaged: boolean,
  serveMode: boolean
): Promise<void> {
  desktop = undefined
  if (!packaged || serveMode || lock.record.role !== 'desktop') {
    return
  }
  if (process.platform === 'linux') {
    const { isWslGuestProcessAsync } =
      await import('../../wsl/filesystem/wsl-guest-windows-drive-path')
    if (await isWslGuestProcessAsync()) {
      return
    }
  }
  desktop = lock
}

export function journalRetirementDesktop(): OrcadInstanceLock | undefined {
  return desktop
}
