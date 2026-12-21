import {
  LOFT_UNINSTALL_STEPS,
  type LoftUninstallAgentEntry,
  type LoftUninstallEntryState,
  type LoftUninstallHostEntry,
  type LoftUninstallPlan,
  type LoftUninstallRunStepArgs,
  type LoftUninstallStep
} from '../../../../../../shared/uninstall/loft-uninstall-types'

export function isLoftUninstallProblem(state: LoftUninstallEntryState): boolean {
  return state === 'error' || state === 'needs-user'
}

export function getLoftUninstallStepStates(
  plan: LoftUninstallPlan,
  step: LoftUninstallStep
): LoftUninstallEntryState[] {
  switch (step) {
    case 'agent-hooks':
      return plan.agents.map((entry) => entry.state)
    case 'cli-command':
      return plan.cliCommand ? [plan.cliCommand.state] : []
    case 'background-service':
      return plan.backgroundService ? [plan.backgroundService.state] : []
    case 'hook-scripts':
      return plan.hookScripts ? [plan.hookScripts.state] : []
    case 'ssh-hosts':
      return plan.hosts.map((entry) => entry.state)
    case 'terminal-daemon':
      return plan.terminalDaemon ? [plan.terminalDaemon.state] : []
  }
}

export function countLoftUninstallProblems(plan: LoftUninstallPlan): number {
  return LOFT_UNINSTALL_STEPS.flatMap((step) => getLoftUninstallStepStates(plan, step)).filter(
    isLoftUninstallProblem
  ).length
}

/** Kept for a reason that can still clear (an agent that failed), not because another Agent Loft build uses it. */
export function countLoftUninstallPendingKept(plan: LoftUninstallPlan): number {
  if (plan.otherLoftBuildName) {
    return 0
  }
  return LOFT_UNINSTALL_STEPS.flatMap((step) => getLoftUninstallStepStates(plan, step)).filter(
    (state) => state === 'kept-shared'
  ).length
}

/** The scripts stay while any agent still runs them; once a retry clears the last agent they can go. */
export function shouldRemoveHookScriptsAfterAgentRetry(plan: LoftUninstallPlan): boolean {
  return (
    plan.otherLoftBuildName === null &&
    plan.hookScripts !== null &&
    plan.hookScripts.state !== 'removed' &&
    plan.agents.every((entry) => entry.state === 'removed' || entry.state === 'kept-shared')
  )
}

// An entry the step ran on but the returned plan no longer lists is gone from disk.
function mergeById<T extends { state: LoftUninstallEntryState }>(
  previous: T[],
  next: T[],
  idOf: (entry: T) => string,
  only: readonly string[] | undefined
): T[] {
  const nextById = new Map(next.map((entry) => [idOf(entry), entry]))
  return previous.map((entry) => {
    const id = idOf(entry)
    if (only && !only.includes(id)) {
      return entry
    }
    return nextById.get(id) ?? { ...entry, state: 'removed' }
  })
}

function mergeSimple<T extends { state: LoftUninstallEntryState }>(
  previous: T | null,
  next: T | null
): T | null {
  if (!previous) {
    return null
  }
  return next ?? { ...previous, state: 'removed' }
}

const agentId = (entry: LoftUninstallAgentEntry): string => entry.agent
const hostId = (entry: LoftUninstallHostEntry): string => entry.hostId

/** Takes only the entries the step ran on, so a backend rescan can't drop rows the user is reading. */
export function mergeLoftUninstallStepResult(
  previous: LoftUninstallPlan,
  next: LoftUninstallPlan,
  { step, only }: LoftUninstallRunStepArgs
): LoftUninstallPlan {
  switch (step) {
    case 'agent-hooks':
      return { ...previous, agents: mergeById(previous.agents, next.agents, agentId, only) }
    case 'cli-command':
      return { ...previous, cliCommand: mergeSimple(previous.cliCommand, next.cliCommand) }
    case 'background-service':
      return {
        ...previous,
        backgroundService: mergeSimple(previous.backgroundService, next.backgroundService)
      }
    case 'hook-scripts':
      return { ...previous, hookScripts: mergeSimple(previous.hookScripts, next.hookScripts) }
    case 'ssh-hosts':
      return { ...previous, hosts: mergeById(previous.hosts, next.hosts, hostId, only) }
    case 'terminal-daemon':
      return {
        ...previous,
        terminalDaemon: mergeSimple(previous.terminalDaemon, next.terminalDaemon)
      }
  }
}

export function markLoftUninstallStepFailed(
  plan: LoftUninstallPlan,
  { step, only }: LoftUninstallRunStepArgs,
  detail: string
): LoftUninstallPlan {
  const fail = <T extends { state: LoftUninstallEntryState; detail: string | null }>(
    entry: T
  ): T => ({ ...entry, state: 'error', detail })
  const failListed = <T extends { state: LoftUninstallEntryState; detail: string | null }>(
    entries: T[],
    idOf: (entry: T) => string
  ): T[] => entries.map((entry) => (only && !only.includes(idOf(entry)) ? entry : fail(entry)))
  switch (step) {
    case 'agent-hooks':
      return { ...plan, agents: failListed(plan.agents, agentId) }
    case 'cli-command':
      return { ...plan, cliCommand: plan.cliCommand && fail(plan.cliCommand) }
    case 'background-service':
      return { ...plan, backgroundService: plan.backgroundService && fail(plan.backgroundService) }
    case 'hook-scripts':
      return { ...plan, hookScripts: plan.hookScripts && fail(plan.hookScripts) }
    case 'ssh-hosts':
      return { ...plan, hosts: failListed(plan.hosts, hostId) }
    case 'terminal-daemon':
      return { ...plan, terminalDaemon: plan.terminalDaemon && fail(plan.terminalDaemon) }
  }
}

/** Runs one step and folds its result into the plan; a thrown step marks its own rows as errors. */
async function runLoftUninstallStep(
  plan: LoftUninstallPlan,
  args: LoftUninstallRunStepArgs,
  runStep: (args: LoftUninstallRunStepArgs) => Promise<LoftUninstallPlan>,
  failureDetail: string
): Promise<LoftUninstallPlan> {
  try {
    return mergeLoftUninstallStepResult(plan, await runStep(args), args)
  } catch (error) {
    console.error(`[uninstall] step ${args.step} failed:`, error)
    return markLoftUninstallStepFailed(plan, args, failureDetail)
  }
}

/** Runs every step the plan has entries for, in order; one failed step doesn't stop the rest. */
export async function runLoftUninstallSteps(
  initial: LoftUninstallPlan,
  runStep: (args: LoftUninstallRunStepArgs) => Promise<LoftUninstallPlan>,
  failureDetail: string,
  onProgress: (plan: LoftUninstallPlan, runningStep: LoftUninstallStep | null) => void
): Promise<LoftUninstallPlan> {
  let plan = initial
  for (const step of LOFT_UNINSTALL_STEPS) {
    if (getLoftUninstallStepStates(plan, step).length === 0) {
      continue
    }
    onProgress(plan, step)
    plan = await runLoftUninstallStep(plan, { step }, runStep, failureDetail)
  }
  onProgress(plan, null)
  return plan
}
