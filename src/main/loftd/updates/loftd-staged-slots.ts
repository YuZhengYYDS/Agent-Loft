import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { LOFTD_SERVER_ENTRY_FILENAME } from '../../../shared/remote-runtime/loftd-distribution/loftd-artifacts'
import { LEGACY_LOFTD_SLOT_ENTRY_NAMES } from '../../../shared/remote-runtime/loftd-distribution/loftd-slot-entry-names'
import { loftdTarballCoreArtifactsFor } from '../../../shared/remote-runtime/serve-supervisor/loftd-supervised-update-handoff'
import { createLocalLoftdHostTransport } from '../../managed-server/install/loftd-local-host-transport'
import { ORCAD_INSTALL_MODEL } from '../../managed-server/install/remote-install-model'
import { isRemoteInstallComplete } from '../../managed-server/install/remote-versioned-install'
import type { RemoteHostPlatform } from '../../ssh/remote-host/ssh-remote-platform'

/** A local slot's core files; a release tarball built before 1.8.0 keeps the 1.7.x entry names. */
export function loftdTarballCoreArtifactsIn(dir: string): readonly string[] {
  return loftdTarballCoreArtifactsFor(
    existsSync(join(dir, LOFTD_SERVER_ENTRY_FILENAME))
      ? LOFTD_SERVER_ENTRY_FILENAME
      : LEGACY_LOFTD_SLOT_ENTRY_NAMES.server
  )
}

/** Whether a staged slot still holds every artifact; a host stop ends the probe's process group. */
export function probeLoftdSlotComplete(
  remoteDir: string,
  host: RemoteHostPlatform,
  signal: AbortSignal
): Promise<boolean> {
  return isRemoteInstallComplete(
    createLocalLoftdHostTransport({ signal }),
    {
      ...ORCAD_INSTALL_MODEL,
      requiredArtifacts: () => [...loftdTarballCoreArtifactsIn(remoteDir)]
    },
    remoteDir,
    host,
    { signal }
  )
}

/** Single owned collector: coalesces follow-up sweeps, pauses while staging, and stops only on host shutdown. */
export function createOwnedSlotCollector(runPass: () => Promise<unknown>, signal: AbortSignal) {
  let active: Promise<void> | null = null
  let pending = false
  let paused = false
  const start = (): void => {
    if (active || !pending || paused || signal.aborted) {
      return
    }
    const run = (async () => {
      // Yield one turn so the operation that published ready status clears before collection starts.
      await Promise.resolve()
      while (pending && !paused && !signal.aborted) {
        pending = false
        await runPass().catch(() => undefined)
      }
    })().finally(() => {
      if (active === run) {
        active = null
      }
      start()
    })
    active = run
  }
  return {
    schedule: (): void => {
      if (!signal.aborted) {
        pending = true
        start()
      }
    },
    pauseForStaging: async (): Promise<void> => {
      paused = true
      await active
    },
    resumeAfterStaging: (): void => {
      paused = false
      start()
    },
    settled: async (): Promise<void> => {
      await active
    }
  }
}
