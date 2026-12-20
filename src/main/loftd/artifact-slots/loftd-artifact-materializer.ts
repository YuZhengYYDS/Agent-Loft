import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { chmod, copyFile, mkdir, readFile, rename, rm, utimes, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { getAppEnvironment } from '../../../shared/app-lifecycle/app-environment'
import { waitForPromiseWithSignal } from '../../../shared/concurrency/abort-signal-reason'
import {
  ORCAD_MOBILE_WEB_DIR,
  ORCAD_MOBILE_WEB_MANIFEST,
  ORCAD_NODE_RUNTIME_MARKER_FILENAME,
  LOFTD_SERVER_TARGET_FILENAME,
  ORCAD_TEMPLATE_MANIFEST_FILENAME,
  ORCAD_TEMPLATE_TARGETS_DIR,
  LOFTD_VERSION_FILENAME,
  compareCodeUnits,
  isLoftdMobileWebAssetPath
} from '../../../shared/remote-runtime/loftd-distribution/loftd-artifacts'
import {
  pinnedNodeRuntimeAsset,
  type NodeRuntimeTarget
} from '../../../shared/node-runtime/node-runtime-pin'
import { findLoftdCachePath } from '../../node-runtime/loftd-cache-path'
import type { PinnedRuntimeMaterializeOptions } from '../../node-runtime/pinned-runtime-materializer'
import {
  readLoftdArtifactVerificationRecord,
  type LoftdArtifactVerificationRecord
} from './loftd-artifact-verification-record'
import { loftdArtifactSlotName } from './loftd-artifact-slot-name'
import {
  recordedSlotFromSignatures,
  rememberVerification,
  sameHashes,
  slotMatchesRecord,
  verifiedArtifactIdentity,
  verifyCompleteArtifact
} from './loftd-artifact-source-verification'
import {
  resolveExpectedTemplateSha256,
  resolveTemplateArtifactSources
} from './loftd-template-sources'
import {
  isStandaloneBunTemplateManifest,
  LoftdTemplateManifestSchema,
  resolveManifestTarget,
  type LoftdTemplateManifest
} from './loftd-template-manifest'
import { LoftdArtifactsUnavailableError } from '../diagnostics/loftd-host-unavailable'

type MaterializeOptions = PinnedRuntimeMaterializeOptions & {
  templateDir?: string
  cacheRoot?: string
  /** WSL wake only: trust recorded stat signatures instead of rehashing bytes. */
  trustVerificationRecord?: boolean
}

const materializations = new Map<string, Promise<string>>()
// Retain handed-out slots: concurrent deployments may still be reading them.
const materializedVersions = new Set<string>()
// Callers that trust no record on disk (SSH, local serve) remember what this process hashed.
const processVerificationRecords = new Map<string, LoftdArtifactVerificationRecord>()

export function materializedLoftdArtifactVersions(): ReadonlySet<string> {
  return materializedVersions
}

/** Reference the runtime separately from the verified slot. */
export async function materializeLoftdArtifact(
  target: NodeRuntimeTarget,
  options: MaterializeOptions = {}
): Promise<string> {
  options.signal?.throwIfAborted()
  const templateDir = options.templateDir ?? resolveLoftdTemplateDir()
  const cacheRoot =
    options.cacheRoot ?? join(getAppEnvironment().getPath('userData'), 'orcad-artifacts')
  const trustVerificationRecord = options.trustVerificationRecord === true
  // SSH/local callers must not join fills that trust verification records.
  const key = `${templateDir}\0${cacheRoot}\0${target}\0${trustVerificationRecord}`
  const existing = materializations.get(key)
  if (existing) {
    return waitForPromiseWithSignal(existing, options.signal)
  }
  // Cancellation detaches one caller; the bounded cache fill still serves other deployments.
  const pending = assembleLoftdArtifact({
    templateDir,
    cacheRoot,
    target,
    trustVerificationRecord
  }).finally(() => materializations.delete(key))
  materializations.set(key, pending)
  return waitForPromiseWithSignal(pending, options.signal)
}

export async function assembleLoftdArtifact(args: {
  templateDir: string
  cacheRoot: string
  target: NodeRuntimeTarget
  manifest?: LoftdTemplateManifest
  now?: () => number
  /** Disabled for SSH/local serve: no record on disk, only what this process already hashed. */
  trustVerificationRecord?: boolean
}): Promise<string> {
  const trust = args.trustVerificationRecord === true
  const manifest = args.manifest ?? (await readTemplateManifest(args.templateDir))
  const mobileWebAssets = templateMobileWebAssets(manifest)
  const sources = resolveTemplateArtifactSources(
    args.templateDir,
    args.target,
    manifest,
    mobileWebAssets
  )
  const expected = resolveExpectedTemplateSha256(args.target, manifest, mobileWebAssets)
  const targetRoot = join(args.cacheRoot, args.target)
  const nowMs = (args.now ?? Date.now)()
  const record = trust
    ? await readLoftdArtifactVerificationRecord(targetRoot)
    : (processVerificationRecords.get(targetRoot) ?? null)
  const identity = await verifiedArtifactIdentity(sources, expected, record, nowMs)
  const remember = (slot: Parameters<typeof rememberVerification>[3]): Promise<void> =>
    trust
      ? rememberVerification(targetRoot, record, identity, slot)
      : rememberVerification(targetRoot, record, identity, slot, async (root, next) => {
          processVerificationRecords.set(root, next)
        })
  await verifyTemplateMarkers(args.templateDir, args.target, manifest)
  const { fullVersion, sourceHashes } = identity
  const recordedSlot =
    record && record.contentDigest === identity.contentDigest && sameHashes(record, sourceHashes)
      ? record.slot
      : null
  let verifiedSlot: LoftdArtifactVerificationRecord['slot'] = null
  const cached = await findLoftdCachePath(
    (attempt) => join(targetRoot, loftdArtifactSlotName(fullVersion, attempt)),
    async (path) => {
      if (await slotMatchesRecord(path, fullVersion, sources, recordedSlot, nowMs)) {
        verifiedSlot = recordedSlot
        return true
      }
      const signatures = await verifyCompleteArtifact(
        path,
        fullVersion,
        sources,
        sourceHashes,
        nowMs
      )
      if (!signatures) {
        return false
      }
      verifiedSlot = recordedSlotFromSignatures(path, sources, signatures)
      return true
    }
  )
  const targetDir = cached.path
  materializedVersions.add(fullVersion)
  if (cached.verified) {
    const now = new Date()
    await utimes(targetDir, now, now).catch(() => undefined)
    await remember(verifiedSlot)
    return targetDir
  }
  await mkdir(targetRoot, { recursive: true })
  const stagingDir = join(targetRoot, `.staging-${process.pid}-${randomUUID()}`)
  try {
    for (const source of sources) {
      const destination = join(stagingDir, source.filename)
      await mkdir(dirname(destination), { recursive: true })
      await copyFile(source.path, destination)
      if (source.executable && !args.target.startsWith('win32-')) {
        await chmod(destination, 0o755)
      }
    }
    await writeFile(join(stagingDir, LOFTD_VERSION_FILENAME), `${fullVersion}\n`, { mode: 0o600 })
    if (!(await verifyCompleteArtifact(stagingDir, fullVersion, sources, sourceHashes, nowMs))) {
      throw new Error('Orcad artifact sources changed while copying')
    }
    try {
      await rename(stagingDir, targetDir)
    } catch (error) {
      if (!(await verifyCompleteArtifact(targetDir, fullVersion, sources, sourceHashes, nowMs))) {
        throw new Error(`Orcad artifact cache entry is unavailable or corrupted: ${targetDir}`, {
          cause: error
        })
      }
    }
    // Fresh copies are unsettled, so the next launch must hash again.
    await remember(null)
    return targetDir
  } finally {
    await rm(stagingDir, { recursive: true, force: true })
  }
}

/** Read asset names from the verified template manifest without extra WSL-wake file reads. */
function templateMobileWebAssets(manifest: LoftdTemplateManifest): string[] {
  const prefix = `${ORCAD_MOBILE_WEB_DIR}/`
  if (
    manifest.schemaVersion === 5 &&
    (Object.keys(manifest.commonSha256).some((name) => name.startsWith(prefix)) ||
      Object.values(manifest.packagedCommonPaths ?? {}).some((path) => path.includes('/' + prefix)))
  ) {
    throw new Error('Unexpected mobile assets in desktop server template')
  }
  const assets = Object.keys(manifest.commonSha256).filter(
    (filename) => filename.startsWith(prefix) && filename !== ORCAD_MOBILE_WEB_MANIFEST
  )
  // Asset names become slot copy destinations; reject paths that escape.
  const unsafe = assets.find(
    (filename) => !isLoftdMobileWebAssetPath(filename.slice(prefix.length))
  )
  if (unsafe) {
    throw new Error(`Packaged orcad template names an unsafe page asset: ${unsafe}`)
  }
  return assets.sort(compareCodeUnits)
}

async function readTemplateManifest(templateDir: string): Promise<LoftdTemplateManifest> {
  return LoftdTemplateManifestSchema.parse(
    JSON.parse(await readFile(join(templateDir, ORCAD_TEMPLATE_MANIFEST_FILENAME), 'utf8'))
  )
}

async function verifyTemplateMarkers(
  templateDir: string,
  target: NodeRuntimeTarget,
  manifest: LoftdTemplateManifest
): Promise<void> {
  const resolvedTarget = resolveManifestTarget(manifest, target)
  const targetDir = join(templateDir, ORCAD_TEMPLATE_TARGETS_DIR, resolvedTarget)
  if (
    (await readFile(join(targetDir, LOFTD_SERVER_TARGET_FILENAME), 'utf8')).trim() !==
    resolvedTarget
  ) {
    throw new Error(`Packaged orcad template target identity does not match ${resolvedTarget}`)
  }
  if (isStandaloneBunTemplateManifest(manifest)) {
    return
  }
  // Match this client’s runtime pin: it is the runtime the client will upload.
  const runtimeReference = await readFile(
    join(targetDir, ORCAD_NODE_RUNTIME_MARKER_FILENAME),
    'utf8'
  )
  if (runtimeReference.trim() !== pinnedNodeRuntimeAsset(target).executableSha256) {
    throw new Error(`Packaged orcad template ${target} does not reference the pinned Node`)
  }
}

export function getLoftdTemplateCandidates(): string[] {
  const candidates: string[] = []
  const configuredOverride =
    process.env.AGENT_LOFT_LOFTD_TEMPLATE_PATH ?? process.env.ORCA_ORCAD_TEMPLATE_PATH
  if (configuredOverride) {
    candidates.push(configuredOverride)
  }
  if (process.resourcesPath) {
    candidates.push(join(process.resourcesPath, 'orcad-template'))
  }
  const appPath = getAppEnvironment().getAppPath()
  candidates.push(
    join(appPath, 'out', 'orcad-template'),
    join(appPath, 'resources', 'orcad-template')
  )
  return [...new Set(candidates)]
}

export function hasLoftdTemplate(): boolean {
  return getLoftdTemplateCandidates().some((candidate) => existsSync(candidate))
}

function resolveLoftdTemplateDir(): string {
  const found = getLoftdTemplateCandidates().find((candidate) => existsSync(candidate))
  if (!found) {
    throw new LoftdArtifactsUnavailableError('The packaged orcad deployment template is missing')
  }
  return found
}

export function resetLoftdArtifactMaterializationsForTests(): void {
  materializations.clear()
  processVerificationRecords.clear()
}
