import { projectFiles, preferredName } from '../../shared/project-file-paths'
import { basename, resolve } from 'node:path'
import type { EnvironmentDoctorCheck } from '../../shared/workspace-setup/environment-doctor/environment-doctor-types'
import { parseOrcaYaml } from '../../shared/workspace-setup/orca-yaml'
import {
  check,
  PROBE_TIMEOUT_MS,
  runSafely,
  withOutputTail,
  type EnvironmentDoctorCommandResult,
  type EnvironmentDoctorDeps
} from './environment-doctor-check'
import type { GitCheckoutProbe } from './environment-doctor-git'

// Orca writes .cmd or .sh on Windows depending on the script's shell, so look for both.
const SETUP_RUNNER_NAMES = ['orca/setup-runner.sh', 'orca/setup-runner.cmd'] as const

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
  const file = deps.projectFile
    ? basename(await deps.projectFile(context.root))
    : preferredName(
        context.root,
        projectFiles,
        await deps.exists(resolve(context.root, projectFiles[0])),
        await deps.exists(resolve(context.root, projectFiles[1]))
      )
  const checks = await checkSetupScript(deps, context, file)
  // legacy-read: repositories set up for Agent Loft <=1.6.5 may still have only orca.yaml.
  return file === projectFiles[1]
    ? [
        check(
          'setup',
          'setup.legacyFile',
          'warn',
          'This repository uses orca.yaml. Agent Loft still reads it while agent-loft.yaml is missing, but a future version will not.',
          { remediation: 'Rename orca.yaml to agent-loft.yaml (git mv orca.yaml agent-loft.yaml).' }
        ),
        ...checks
      ]
    : checks
}

async function checkSetupScript(
  deps: EnvironmentDoctorDeps,
  context: Parameters<typeof checkSetup>[1],
  file: string
): Promise<EnvironmentDoctorCheck[]> {
  const yaml = await context.readRepoFile(file)
  const script = yaml ? parseOrcaYaml(yaml)?.scripts.setup?.trim() : undefined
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

/** ORCA_ROOT_PATH is the primary checkout; a linked worktree's common dir is <primary>/.git. */
function primaryCheckout(root: string, checkout: GitCheckoutProbe): string {
  if (checkout.kind !== 'checkout' || !/[\\/]\.git$/.test(checkout.commonDir)) {
    return root
  }
  return checkout.commonDir.replace(/[\\/]\.git$/, '')
}
