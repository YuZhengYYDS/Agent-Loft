import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import type {
  LoftUninstallFinishAction,
  LoftUninstallPlan,
  LoftUninstallRunStepArgs,
  LoftUninstallStep
} from '../../../../../../shared/uninstall/loft-uninstall-types'
import { useMountedRef } from '@/hooks/useMountedRef'
import { translate } from '@/i18n/i18n'
import {
  markLoftUninstallStepFailed,
  mergeLoftUninstallStepResult,
  runLoftUninstallSteps,
  shouldRemoveHookScriptsAfterAgentRetry
} from './loft-uninstall-plan-state'

export type LoftUninstallPhase = 'idle' | 'running' | 'done'

export type LoftUninstallModel = {
  plan: LoftUninstallPlan | null
  loadFailed: boolean
  phase: LoftUninstallPhase
  runningStep: LoftUninstallStep | null
  /** `step` or `step:id` keys with a retry in flight. */
  retrying: ReadonlySet<string>
  start: () => void
  retry: (args: LoftUninstallRunStepArgs) => void
  reload: () => void
  finish: (action: LoftUninstallFinishAction) => void
}

export function loftUninstallRetryKey(step: LoftUninstallStep, id?: string): string {
  return id ? `${step}:${id}` : step
}

const failureDetail = (): string =>
  translate('settings.uninstall.stepFailed', 'Agent Loft could not finish this step.')

/** Loads the plan on mount (the collapsed summary names every part) and drives the step runner. */
export function useLoftUninstall(): LoftUninstallModel {
  const mountedRef = useMountedRef()
  const [plan, setPlan] = useState<LoftUninstallPlan | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [phase, setPhase] = useState<LoftUninstallPhase>('idle')
  const [runningStep, setRunningStep] = useState<LoftUninstallStep | null>(null)
  const [retrying, setRetrying] = useState<ReadonlySet<string>>(() => new Set())
  const planRef = useRef<LoftUninstallPlan | null>(null)

  const applyPlan = useCallback((next: LoftUninstallPlan): void => {
    planRef.current = next
    setPlan(next)
  }, [])

  const reload = useCallback((): void => {
    setLoadFailed(false)
    window.api.loftUninstall.getPlan().then(
      (next) => {
        if (mountedRef.current) {
          applyPlan(next)
        }
      },
      (error) => {
        console.error('[uninstall] failed to read the uninstall plan:', error)
        if (mountedRef.current) {
          setLoadFailed(true)
        }
      }
    )
  }, [applyPlan, mountedRef])

  useEffect(() => {
    reload()
  }, [reload])

  const start = useCallback((): void => {
    const initial = planRef.current
    if (!initial || phase !== 'idle') {
      return
    }
    setPhase('running')
    void runLoftUninstallSteps(
      initial,
      (args) => window.api.loftUninstall.runStep(args),
      failureDetail(),
      (next, step) => {
        if (mountedRef.current) {
          applyPlan(next)
          setRunningStep(step)
        }
      }
    ).then(() => {
      if (mountedRef.current) {
        setPhase('done')
      }
    })
  }, [applyPlan, mountedRef, phase])

  const retry = useCallback(
    (args: LoftUninstallRunStepArgs): void => {
      const run = (stepArgs: LoftUninstallRunStepArgs): void => {
        const keys = stepArgs.only?.map((id) => loftUninstallRetryKey(stepArgs.step, id)) ?? [
          loftUninstallRetryKey(stepArgs.step)
        ]
        setRetrying((prev) => new Set([...prev, ...keys]))
        const fold = (update: (current: LoftUninstallPlan) => LoftUninstallPlan): void => {
          if (mountedRef.current && planRef.current) {
            // Into the latest plan, since retries can finish out of order.
            applyPlan(update(planRef.current))
          }
        }
        window.api.loftUninstall
          .runStep(stepArgs)
          .then(
            (next) => {
              fold((current) => mergeLoftUninstallStepResult(current, next, stepArgs))
              // The run kept the scripts for the agent that failed; now nothing uses them.
              if (
                stepArgs.step === 'agent-hooks' &&
                mountedRef.current &&
                planRef.current &&
                shouldRemoveHookScriptsAfterAgentRetry(planRef.current)
              ) {
                run({ step: 'hook-scripts' })
              }
            },
            (error) => {
              console.error(`[uninstall] retry of ${stepArgs.step} failed:`, error)
              fold((current) => markLoftUninstallStepFailed(current, stepArgs, failureDetail()))
            }
          )
          .finally(() => {
            if (mountedRef.current) {
              setRetrying((prev) => new Set([...prev].filter((key) => !keys.includes(key))))
            }
          })
      }
      run(args)
    },
    [applyPlan, mountedRef]
  )

  const finish = useCallback((action: LoftUninstallFinishAction): void => {
    window.api.loftUninstall.finish(action).catch((error) => {
      console.error(`[uninstall] finish(${action}) failed:`, error)
      toast.error(translate('settings.uninstall.finishFailed', 'Agent Loft could not do that.'))
    })
  }, [])

  return { plan, loadFailed, phase, runningStep, retrying, start, retry, reload, finish }
}
