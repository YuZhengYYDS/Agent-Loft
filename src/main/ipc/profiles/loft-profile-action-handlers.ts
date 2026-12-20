import { ipcMain } from 'electron'
import type { Store } from '../../persistence/loading-store/store'
import type {
  CreateLocalLoftProfileArgs,
  CreateLocalLoftProfileResult,
  CreateCloudLinkedLoftProfileArgs,
  CreateCloudLinkedLoftProfileResult,
  FindLoftProfileProjectsByPathArgs,
  FindLoftProfileProjectsByPathResult,
  LoftProfileAppExit,
  RefreshCurrentLoftProfileAuthResult,
  SwitchLoftProfileArgs,
  SwitchLoftProfileResult,
  TransferLoftProfileProjectArgs,
  TransferLoftProfileProjectResult,
  ConnectCurrentLoftProfileResult,
  SelectLoftProfileOrgArgs,
  SelectLoftProfileOrgResult,
  SignOutCurrentLoftProfileResult
} from '../../../shared/loft-profiles/loft-profiles'
import {
  createLocalLoftProfile,
  getLoftProfileListState,
  setActiveLoftProfile
} from '../../loft-profiles/profile-index-store'
import { initializeNewLoftProfileState } from '../../loft-profiles/storage/new-profile-state'
import { getProfileUserDataPath } from '../../loft-profiles/profile-storage-paths'
import { transferLoftProfileProject } from '../../loft-profiles/project-transfer/profile-project-transfer'
import { transferActiveProfileProject } from '../../loft-profiles/project-transfer/profile-active-transfer'
import { findLoftProfileProjectsByPath } from '../../loft-profiles/catalog/profile-project-presence'
import {
  flushActiveProfileBeforeFileMutation,
  flushActiveProfileBeforeRelaunch
} from '../../loft-profiles/storage/profile-persistence-deadline'
import { normalizeExecutionHostId } from '../../../shared/execution-host/execution-host'
import type { LoftAccountService } from '../../loft-profiles/loft-account-service'
import {
  isLoftCloudConsoleSection,
  type LoftCloudConsoleOpenResult
} from '../../../shared/loft-cloud-console'
import { cancelLoftCloudSignIn } from '../../loft-profiles/cloud-auth/profile-cloud-sign-in-progress'
import { isSignInRequiredByManagedPolicy } from '../../loft-profiles/managed-policy/managed-policy-state'
import { profileIdFromArgs } from './loft-profile-id-arg'
import { scheduleProfileRelaunch } from './loft-profile-relaunch'
import { transferProjectArgsFromUnknown } from './loft-profile-project-transfer-args'
import type { IpcHandleRegistrar } from '../lazy-ipc-handle-group'

export type RegisterLoftProfileHandlersOptions = {
  onBeforeRelaunch?: () => void | Promise<void>
  onRelaunchCommitted?: () => void
}

function findProjectsByPathArgsFromUnknown(args: unknown): FindLoftProfileProjectsByPathArgs {
  if (!args || typeof args !== 'object') {
    throw new Error('invalid_orca_profile_project_path')
  }
  const candidate = args as FindLoftProfileProjectsByPathArgs
  const path = typeof candidate.path === 'string' ? candidate.path.trim() : ''
  if (!path) {
    throw new Error('invalid_orca_profile_project_path')
  }
  let executionHostId: FindLoftProfileProjectsByPathArgs['executionHostId'] = null
  if (candidate.executionHostId !== null && candidate.executionHostId !== undefined) {
    if (typeof candidate.executionHostId !== 'string') {
      throw new Error('invalid_orca_profile_project_path')
    }
    executionHostId = normalizeExecutionHostId(candidate.executionHostId)
    if (!executionHostId) {
      throw new Error('invalid_orca_profile_project_path')
    }
  }
  return {
    path,
    connectionId:
      typeof candidate.connectionId === 'string' ? candidate.connectionId.trim() || null : null,
    executionHostId,
    excludeProfileId:
      typeof candidate.excludeProfileId === 'string'
        ? candidate.excludeProfileId.trim() || null
        : null
  }
}

function orgIdFromUnknown(args: unknown): string {
  if (!args || typeof args !== 'object') {
    throw new Error('invalid_orca_profile_org_selection')
  }
  const orgId = (args as SelectLoftProfileOrgArgs).orgId?.trim()
  if (!orgId) {
    throw new Error('invalid_orca_profile_org_selection')
  }
  return orgId
}

function createCloudLinkedProfileArgsFromUnknown(args: unknown): CreateCloudLinkedLoftProfileArgs {
  if (!args || typeof args !== 'object') {
    return {}
  }
  const candidate = args as CreateCloudLinkedLoftProfileArgs
  const orgId = typeof candidate.orgId === 'string' ? candidate.orgId.trim() : undefined
  const name = typeof candidate.name === 'string' ? candidate.name.trim() : undefined
  return {
    ...(orgId ? { orgId } : {}),
    ...(name ? { name } : {})
  }
}

async function runBeforeProfileRelaunch(
  options: RegisterLoftProfileHandlersOptions
): Promise<void> {
  try {
    // The active profile or its writer already changed before this hook.
    options.onRelaunchCommitted?.()
    await options.onBeforeRelaunch?.()
  } catch (error) {
    console.warn(
      '[orca-profiles] Pre-relaunch cleanup failed; continuing profile switch:',
      error instanceof Error ? error.name : typeof error
    )
  }
}

export function registerLoftProfileActionHandlers(
  store: Store,
  loftAccount: LoftAccountService,
  options: RegisterLoftProfileHandlersOptions = {},
  ipc: IpcHandleRegistrar = ipcMain
): void {
  ipc.handle(
    'orcaProfiles:createLocal',
    (_event, args?: CreateLocalLoftProfileArgs): CreateLocalLoftProfileResult => {
      if (isSignInRequiredByManagedPolicy()) {
        throw new Error('local_profile_disabled_by_managed_policy')
      }
      const result = createLocalLoftProfile(args)
      initializeNewLoftProfileState(
        result.profile.id,
        store.getSettings().telemetry,
        undefined,
        store.getSettings()
      )
      return result
    }
  )

  ipc.handle(
    'orcaProfiles:switch',
    async (event, args: SwitchLoftProfileArgs): Promise<SwitchLoftProfileResult> => {
      const profileId = profileIdFromArgs(args)
      const current = getLoftProfileListState()
      if (profileId === current.activeProfileId) {
        return { status: 'already-active' }
      }
      if (isSignInRequiredByManagedPolicy()) {
        const target = current.profiles.find((profile) => profile.id === profileId)
        if (!target || target.kind === 'local' || !target.cloud) {
          throw new Error('local_profile_disabled_by_managed_policy')
        }
      }

      // Flush the source profile before switching the startup index; keep its writer alive through relaunch cleanup.
      await flushActiveProfileBeforeRelaunch(store)
      setActiveLoftProfile(profileId)
      await runBeforeProfileRelaunch(options)

      return {
        status: scheduleProfileRelaunch('profile-switch', event.sender, 'profile-switched')
      }
    }
  )

  ipc.handle(
    'orcaProfiles:transferProject',
    async (
      event,
      rawArgs: TransferLoftProfileProjectArgs
    ): Promise<TransferLoftProfileProjectResult> => {
      const args = transferProjectArgsFromUnknown(rawArgs)
      const current = getLoftProfileListState()
      if (args.targetProfileId === current.activeProfileId) {
        throw new Error('active_target_orca_profile_transfer_requires_relaunch')
      }
      if (args.mode === 'move' && args.sourceProfileId === current.activeProfileId) {
        // Finish transfer before relaunch side effects so validation failure cannot strand the app quitting.
        const result = await transferActiveProfileProject(
          args,
          getProfileUserDataPath(),
          store,
          async () => {
            await runBeforeProfileRelaunch(options)
            scheduleProfileRelaunch('profile-transfer', event.sender)
          }
        )
        if (result.status === 'transferred') {
          await runBeforeProfileRelaunch(options)
          let appExit: LoftProfileAppExit
          try {
            setActiveLoftProfile(args.targetProfileId)
          } finally {
            // The source has already changed and its writer cannot resume.
            appExit = scheduleProfileRelaunch('profile-transfer', event.sender, 'project-moved')
          }
          return { ...result, appExit }
        }
        return result
      }
      if (args.sourceProfileId !== current.activeProfileId) {
        await store.flushPendingOrThrowAsync({ drainToStableGeneration: false })
        return transferLoftProfileProject(args, getProfileUserDataPath())
      }
      const maintenance = await flushActiveProfileBeforeFileMutation(store)
      try {
        return transferLoftProfileProject(args, getProfileUserDataPath())
      } finally {
        await maintenance.resume()
      }
    }
  )

  ipc.handle(
    'orcaProfiles:findProjectProfiles',
    (_event, rawArgs: FindLoftProfileProjectsByPathArgs): FindLoftProfileProjectsByPathResult =>
      findLoftProfileProjectsByPath(
        findProjectsByPathArgsFromUnknown(rawArgs),
        getProfileUserDataPath()
      )
  )

  ipc.handle('orcaProfiles:connectCurrent', (): Promise<ConnectCurrentLoftProfileResult> =>
    loftAccount.connect()
  )

  ipc.handle('orcaProfiles:cancelSignIn', (): void => cancelLoftCloudSignIn())

  ipc.handle(
    'orcaProfiles:createCloudLinked',
    async (
      _event,
      rawArgs?: CreateCloudLinkedLoftProfileArgs
    ): Promise<CreateCloudLinkedLoftProfileResult> =>
      loftAccount.createCloudLinked(createCloudLinkedProfileArgsFromUnknown(rawArgs), (profileId) =>
        initializeNewLoftProfileState(
          profileId,
          store.getSettings().telemetry,
          undefined,
          store.getSettings()
        )
      )
  )

  ipc.handle('orcaProfiles:refreshAuth', (): Promise<RefreshCurrentLoftProfileAuthResult> =>
    loftAccount.refreshAuth()
  )

  ipc.handle('orcaProfiles:signOutCurrent', (): Promise<SignOutCurrentLoftProfileResult> =>
    loftAccount.signOut()
  )

  ipc.handle(
    'orcaProfiles:selectOrg',
    async (_event, rawArgs: SelectLoftProfileOrgArgs): Promise<SelectLoftProfileOrgResult> =>
      loftAccount.selectOrg(orgIdFromUnknown(rawArgs))
  )

  ipc.handle(
    'orcaProfiles:openCloudConsole',
    async (_event, rawArgs: unknown): Promise<LoftCloudConsoleOpenResult> => {
      const section =
        typeof rawArgs === 'object' && rawArgs !== null && 'section' in rawArgs
          ? rawArgs.section
          : undefined
      if (!isLoftCloudConsoleSection(section)) {
        return { status: 'failed', error: 'invalid_orca_cloud_console_section' }
      }
      return loftAccount.openConsole(section)
    }
  )
}
