import { resolve } from 'node:path'
import { parseDocument } from 'yaml'
import { projectFile, unreadProjectFile } from '../../shared/project-file-paths'
import type { EnvironmentDoctorCheck } from '../../shared/workspace-setup/environment-doctor/environment-doctor-types'
import { parseLoftYaml } from '../../shared/workspace-setup/loft-yaml'
import {
  LEGACY_EPHEMERAL_VM_CHECKOUT_MODE,
  LEGACY_SETUP_RUNNER_DIR
} from '../../shared/legacy/orca-persisted-names'
import { LOFT_WORKTREE_CHECKOUT_MODE } from '../../shared/remote-runtime/ephemeral-vm-recipes/ephemeral-vm-loft-values'
import {
  check,
  PROBE_TIMEOUT_MS,
  runSafely,
  withOutputTail,
  type EnvironmentDoctorCommandResult,
  type EnvironmentDoctorDeps
} from './environment-doctor-check'
import type { GitCheckoutProbe } from './environment-doctor-git'

// Agent Loft writes .cmd or .sh on Windows depending on the script's shell, so look for both. A 1.7.x
// build wrote under the old folder, which still proves the setup ran here.
const SETUP_RUNNER_NAMES = [
  'loft/setup-runner.sh',
  'loft/setup-runner.cmd',
  `${LEGACY_SETUP_RUNNER_DIR}/setup-runner.sh`,
  `${LEGACY_SETUP_RUNNER_DIR}/setup-runner.cmd`
] as const

export async function checkSetup(
  deps: EnvironmentDoctorDeps,
  context: {
    root: string
    runSetup: boolean
    checkout: GitCheckoutProbe
    impliesInstall: boolean
    readRepoFile: (relativePath: string) => Promise<string | null>
  }
): Promise<EnvironmentDoctorCheck[]> {
  const checks = [
    ...(await checkLegacyCheckoutMode(context)),
    ...(await checkSetupScript(deps, context, projectFile))
  ]
  return (await hasOnlyUnreadProjectFile(deps, context.root))
    ? [
        check('setup', 'setup.unreadOrcaYaml', 'warn', 'orca.yaml is no longer read.', {
          remediation: 'Run git mv orca.yaml agent-loft.yaml.'
        }),
        ...checks
      ]
    : checks
}

/** The 1.7.x worktree checkout mode still works; suggest the name 1.8.0 writes. */
async function checkLegacyCheckoutMode(
  context: Parameters<typeof checkSetup>[1]
): Promise<EnvironmentDoctorCheck[]> {
  const yaml = await context.readRepoFile(projectFile)
  if (!yaml?.includes(LEGACY_EPHEMERAL_VM_CHECKOUT_MODE)) {
    return []
  }
  let recipes: unknown
  try {
    recipes = parseDocument(yaml).toJS()?.environmentRecipes
  } catch {
    return []
  }
  const ids = (Array.isArray(recipes) ? recipes : [])
    .filter((recipe) => recipe?.checkoutMode === LEGACY_EPHEMERAL_VM_CHECKOUT_MODE)
    .map((recipe) => String(recipe.id ?? '?'))
  return ids.length === 0
    ? []
    : [
        check(
          'setup',
          'setup.recipeCheckoutMode',
          'warn',
          `${projectFile} uses the old checkoutMode "${LEGACY_EPHEMERAL_VM_CHECKOUT_MODE}" (${ids.join(', ')}).`,
          {
            remediation: `Change it to checkoutMode: ${LOFT_WORKTREE_CHECKOUT_MODE}, or omit it: that mode is the default.`
          }
        )
      ]
}

async function hasOnlyUnreadProjectFile(deps: EnvironmentDoctorDeps, root: string) {
  return (
    !(await deps.exists(resolve(root, projectFile))) &&
    (await deps.exists(resolve(root, unreadProjectFile)))
  )
}

async function checkSetupScript(
  deps: EnvironmentDoctorDeps,
  context: Parameters<typeof checkSetup>[1],
  file: string
): Promise<EnvironmentDoctorCheck[]> {
  const yaml = await context.readRepoFile(file)
  const script = yaml ? parseLoftYaml(yaml)?.scripts.setup?.trim() : undefined
  if (!script) {
    return [
      context.impliesInstall
        ? check('setup', 'setup.script', 'warn', 'agent-loft.yaml has no setup script.', {
            remediation:
              'Add scripts.setup to agent-loft.yaml so new workspaces install dependencies.'
          })
        : check('setup', 'setup.script', 'pass', 'No setup script is configured.')
    ]
  }
  if (context.runSetup) {
    const result = await deps
      .runSetupScript({
        worktreePath: context.root,
        rootPath: primaryCheckout(context.root, context.checkout),
        script
      })
      .catch((error: unknown): EnvironmentDoctorCommandResult => ({
        code: null,
        stdout: '',
        stderr: error instanceof Error ? error.message : String(error),
        timedOut: false
      }))
    if (result.code === 0) {
      return [check('setup', 'setup.run', 'pass', 'Setup script ran and exited 0.')]
    }
    return [
      check(
        'setup',
        'setup.run',
        'fail',
        result.timedOut
          ? 'Setup script did not finish in time.'
          : `Setup script exited with code ${result.code ?? 'unknown'}.`,
        {
          remediation: withOutputTail('Fix scripts.setup in agent-loft.yaml, then re-run.', result)
        }
      )
    ]
  }
  const launched =
    context.checkout.kind === 'checkout' && (await setupRunnerExists(context.root, deps))
  return [
    launched
      ? check(
          'setup',
          'setup.run',
          'pass',
          'Setup script is configured and has run here. Use --run-setup to check its exit code.'
        )
      : check('setup', 'setup.run', 'warn', 'Setup script is configured but has not run here.', {
          remediation: 'Re-run the doctor with --run-setup to run it and check the result.'
        })
  ]
}

async function setupRunnerExists(root: string, deps: EnvironmentDoctorDeps): Promise<boolean> {
  const result = await runSafely(
    deps,
    'git',
    ['rev-parse', ...SETUP_RUNNER_NAMES.flatMap((name) => ['--git-path', name])],
    { cwd: root, timeoutMs: PROBE_TIMEOUT_MS }
  )
  if (result.code !== 0) {
    return false
  }
  const paths = result.stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => resolve(root, line))
  for (const path of paths) {
    if (await deps.exists(path)) {
      return true
    }
  }
  return false
}

/** AGENT_LOFT_ROOT_PATH is the primary checkout; a linked worktree's common dir is <primary>/.git. */
function primaryCheckout(root: string, checkout: GitCheckoutProbe): string {
  if (checkout.kind !== 'checkout' || !/[\\/]\.git$/.test(checkout.commonDir)) {
    return root
  }
  return checkout.commonDir.replace(/[\\/]\.git$/, '')
}
