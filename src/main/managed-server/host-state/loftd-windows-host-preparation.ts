// Stage pinned Node and a content-addressed host script so Windows operations share verified bytes without replacing running clients' code.
import { join } from 'node:path'
import { getAppEnvironment } from '../../../shared/app-lifecycle/app-environment'
import type { NodeRuntimeTarget } from '../../../shared/node-runtime/node-runtime-pin'
import { ensureRemoteLoftdNodeRuntime } from '../install/loftd-remote-node-runtime'
import {
  installLoftdWindowsHostScript,
  loftdRemoteBaseDir
} from '../install/loftd-remote-windows-node'
import { materializeNodeRuntimeArchive } from '../../node-runtime/pinned-runtime-materializer'
import type { LoftdHostTransport } from '../install/loftd-host-transport'
import { joinRemotePath, type RemoteHostPlatform } from '../../ssh/remote-host/ssh-remote-platform'

export async function prepareWindowsLoftdHost(options: {
  conn: LoftdHostTransport
  host: RemoteHostPlatform
  remoteHome: string
  serverTarget: NodeRuntimeTarget
  signal?: AbortSignal
}): Promise<void> {
  const baseDir = loftdRemoteBaseDir(options.host, options.remoteHome)
  await ensureRemoteLoftdNodeRuntime({
    conn: options.conn,
    host: options.host,
    // The runtime store is a sibling of slots; only this synthetic slot's parent is used.
    slotDir: joinRemotePath(options.host, baseDir, 'orcad-host'),
    target: options.serverTarget,
    archivePath: () =>
      materializeNodeRuntimeArchive(
        options.serverTarget,
        join(getAppEnvironment().getPath('userData'), 'loftd-artifacts'),
        { signal: options.signal }
      ),
    signal: options.signal
  })
  await installLoftdWindowsHostScript(options, baseDir)
}
