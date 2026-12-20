import { readFile, realpath, stat } from 'node:fs/promises'
import { isAbsolute, join, relative, sep } from 'node:path'
import { z } from 'zod'
import { isQualifiedPluginKey } from '../../../shared/plugins/frames/plugin-tab-key'
import { pluginRelativeDirectorySchema } from '../../../shared/plugins/manifest/plugin-manifest-fields'
import { hasOfficialPluginPublisher } from '../../../shared/plugins/catalog/plugin-marketplace'
import { getPluginsDataDir, getUserPluginsDir } from '../discovery/plugin-discovery'
import { installBundledPlugin } from '../installation/plugin-install'
import { readPluginLockfile } from '../installation/plugin-install-lockfile-store'
import { retireBundledPlugin } from '../installation/plugin-removal'
import { inspectPluginInstallTree } from '../installation/plugin-install-staging'
import { readPluginCurrentPointer } from '../installation/plugin-current-pointer'
import { hashPluginTree } from '../artifacts/plugin-content-hash'
import { lazyZodSchema } from '../../../shared/schema/lazy-zod-schema'
import loftBundles from './loft-bundles.json'

const bundledIdentity = (key: string): boolean =>
  hasOfficialPluginPublisher(key) || loftBundles.some((pin) => pin.pluginKey === key)

export const BUNDLED_PLUGIN_INDEX_FILENAME = 'bundled-plugins.json'
const BUNDLED_PLUGIN_INDEX_MAX_BYTES = 64 * 1024

const bundledPluginIndexSchema = lazyZodSchema(() =>
  z
    .object({
      version: z.literal(1),
      plugins: z
        .array(
          z
            .object({
              pluginKey: z
                .string()
                .refine(isQualifiedPluginKey, 'invalid qualified plugin identity')
                .refine(
                  bundledIdentity,
                  'bundled plugins must use the official publisher or a pinned Agent Loft identity'
                ),
              path: pluginRelativeDirectorySchema,
              contentHash: z.string().regex(/^[0-9a-f]{64}$/)
            })
            .strict()
        )
        .max(32)
    })
    .strict()
    .superRefine((index, ctx) => {
      const keys = new Set<string>()
      for (const [entryIndex, plugin] of index.plugins.entries()) {
        const pin = loftBundles.find((entry) => entry.pluginKey === plugin.pluginKey)
        if (pin && (plugin.path !== pin.pluginKey || plugin.contentHash !== pin.contentHash)) {
          ctx.addIssue({
            code: 'custom',
            path: ['plugins', entryIndex],
            message: 'unexpected Agent Loft bundle'
          })
        }
        if (keys.has(plugin.pluginKey)) {
          ctx.addIssue({
            code: 'custom',
            path: ['plugins', entryIndex, 'pluginKey'],
            message: 'duplicate bundled plugin identity'
          })
        }
        keys.add(plugin.pluginKey)
      }
    })
)

export type PluginBundledBootstrapResult = {
  installed: string[]
  unchanged: string[]
  /** Previously bundled plugins this release stopped shipping, now uninstalled. */
  retired: string[]
  errors: { pluginKey: string; error: string }[]
}

export function resolveBundledPluginRoot(options: {
  isPackaged: boolean
  resourcesPath: string
  appPath: string
}): string {
  return options.isPackaged
    ? join(options.resourcesPath, 'plugins', 'launch')
    : join(options.appPath, 'resources', 'plugins', 'launch')
}

/** The running app's bundled plugin root. */
export function bundledPluginRootForApp(app: {
  isPackaged: boolean
  getAppPath(): string
}): string {
  return resolveBundledPluginRoot({
    isPackaged: app.isPackaged,
    resourcesPath: process.resourcesPath,
    appPath: app.getAppPath()
  })
}

async function readBundledPluginIndex(
  root: string
): Promise<z.infer<typeof bundledPluginIndexSchema>> {
  const indexPath = join(root, BUNDLED_PLUGIN_INDEX_FILENAME)
  const metadata = await stat(indexPath)
  if (!metadata.isFile() || metadata.size > BUNDLED_PLUGIN_INDEX_MAX_BYTES) {
    throw new Error(`bundled plugin index exceeds ${BUNDLED_PLUGIN_INDEX_MAX_BYTES} bytes`)
  }
  return bundledPluginIndexSchema.parse(JSON.parse(await readFile(indexPath, 'utf8')))
}

/** Whether this release ships the plugin; false when the index can't be read. */
export async function isBundledPluginKey(root: string, pluginKey: string): Promise<boolean> {
  if (!bundledIdentity(pluginKey)) {
    return false
  }
  const index = await readBundledPluginIndex(root).catch(() => null)
  return index?.plugins.some((entry) => entry.pluginKey === pluginKey) ?? false
}

async function resolveBundlePath(root: string, path: string): Promise<string> {
  const [resolvedRoot, resolvedPath] = await Promise.all([
    realpath(root),
    realpath(join(root, path))
  ])
  const fromRoot = relative(resolvedRoot, resolvedPath)
  if (!fromRoot || fromRoot === '..' || fromRoot.startsWith(`..${sep}`) || isAbsolute(fromRoot)) {
    throw new Error('bundled plugin path escapes the resource root')
  }
  return resolvedPath
}

async function bundledInstallIsIntact(
  pluginsDir: string,
  pluginKey: string,
  contentHash: string,
  /** 1.7.x editions (`legacyHash`, `previousHashes`) carry the old-domain hash. */
  legacyDomain = false
): Promise<boolean> {
  const pluginDir = join(pluginsDir, pluginKey)
  if ((await readPluginCurrentPointer(pluginDir).catch(() => null)) !== contentHash) {
    return false
  }
  const hashed = await hashPluginTree(join(pluginDir, contentHash), { legacyDomain })
  return hashed.ok && hashed.hash === contentHash
}

export async function bootstrapBundledPlugins(options: {
  root: string
  userDataPath: string
  hostVersion: string
  blockedPluginReason?: (pluginKey: string) => string | null
  /** Return false to keep both the previous installation and its settings. */
  migratePreferences?: (legacyKey: string, pluginKey: string) => boolean | Promise<boolean>
  /** Runs before a retired plugin's files are deleted, e.g. to revoke its consent. */
  beforeRetire?: (pluginKey: string) => void | Promise<void>
  /** Runs after a retired plugin's files are gone, e.g. to clear its frame storage. */
  afterRetire?: (pluginKey: string) => void | Promise<void>
}): Promise<PluginBundledBootstrapResult> {
  const index = await readBundledPluginIndex(options.root)
  const pluginsDir = getUserPluginsDir(options.userDataPath)
  const lock = await readPluginLockfile(pluginsDir)
  const result: PluginBundledBootstrapResult = {
    installed: [],
    unchanged: [],
    retired: [],
    errors: []
  }
  for (const entry of index.plugins) {
    const pin = loftBundles.find((item) => item.pluginKey === entry.pluginKey)
    const legacy = pin && lock.plugins[pin.legacyKey]
    // Never replace a user's catalog or custom install, including a modified former bundle.
    if (
      pin &&
      legacy &&
      (legacy.source.kind !== 'bundled' ||
        legacy.source.bundleId !== pin.legacyKey ||
        legacy.contentHash !== pin.legacyHash ||
        !(await bundledInstallIsIntact(pluginsDir, pin.legacyKey, pin.legacyHash, true)))
    ) {
      continue
    }
    const locked = lock.plugins[entry.pluginKey]
    // Why: a catalog install or update of the same plugin is the user's choice; never downgrade it.
    if (locked && locked.source.kind !== 'bundled') {
      continue
    }
    if (
      locked?.source.kind === 'bundled' &&
      locked.source.bundleId === entry.pluginKey &&
      locked.contentHash === entry.contentHash &&
      (await bundledInstallIsIntact(pluginsDir, entry.pluginKey, entry.contentHash))
    ) {
      result.unchanged.push(entry.pluginKey)
      continue
    }
    // Never repair over a modified local edition or an unrecognized lock.
    // Why previousHashes: an intact older edition (e.g. 1.7.x, old plugin API) must still upgrade.
    if (
      pin &&
      locked &&
      !(
        locked.source.kind === 'bundled' &&
        locked.source.bundleId === entry.pluginKey &&
        pin.previousHashes.includes(locked.contentHash) &&
        (await bundledInstallIsIntact(pluginsDir, entry.pluginKey, locked.contentHash, true))
      )
    ) {
      continue
    }
    try {
      const sourcePath = await resolveBundlePath(options.root, entry.path)
      const inspection = await inspectPluginInstallTree({
        rootDir: sourcePath,
        hostVersion: options.hostVersion,
        identity: { pluginKey: entry.pluginKey }
      })
      if (!inspection.ok) {
        throw new Error(inspection.error)
      }
      if (inspection.contentHash !== entry.contentHash) {
        throw new Error('bundled plugin content does not match its release index')
      }
      const installed = await installBundledPlugin({
        pluginsDir,
        sourcePath,
        hostVersion: options.hostVersion,
        expectedPluginKey: entry.pluginKey,
        blockedPluginReason: options.blockedPluginReason
      })
      if (!installed.ok) {
        throw new Error(installed.error)
      }
      result.installed.push(entry.pluginKey)
    } catch (error) {
      result.errors.push({
        pluginKey: entry.pluginKey,
        error: error instanceof Error ? error.message : String(error)
      })
    }
  }
  // Why: a release that drops a bundled plugin must not leave it installed but unremovable.
  const shipped = new Set(index.plugins.map((entry) => entry.pluginKey))
  // Only the verified, successfully published replacement can take over preferences.
  // A missing entry, blocked update, failed install or dev override must keep the old one.
  const verified = new Set([...result.installed, ...result.unchanged])
  for (const { legacyKey, pluginKey } of loftBundles) {
    if (
      !lock.plugins[legacyKey] ||
      !verified.has(pluginKey) ||
      options.blockedPluginReason?.(pluginKey) ||
      !(await options.migratePreferences?.(legacyKey, pluginKey))
    ) {
      shipped.add(legacyKey)
    }
  }
  for (const [pluginKey, locked] of Object.entries(lock.plugins)) {
    if (locked.source.kind !== 'bundled' || shipped.has(pluginKey)) {
      continue
    }
    try {
      const retired = await retireBundledPlugin({
        pluginsDir,
        pluginsDataDir: getPluginsDataDir(options.userDataPath),
        pluginKey,
        beforeRemove: () => options.beforeRetire?.(pluginKey)
      })
      if (retired) {
        result.retired.push(pluginKey)
        await options.afterRetire?.(pluginKey)
      }
    } catch (error) {
      result.errors.push({
        pluginKey,
        error: error instanceof Error ? error.message : String(error)
      })
    }
  }
  return result
}
